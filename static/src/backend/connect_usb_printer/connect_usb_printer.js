import { Component, signal, usePlugin, useProps } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { standardWidgetProps } from "@web/views/widgets/standard_widget_props";
import { _t } from "@web/core/l10n/translation";
import { NotificationPlugin } from "@web/core/notifications/notification_plugin";
import { useService } from "@web/core/utils/hooks";
import { WebUsbEscposDevice, printTestPage } from "../../app/utils/webusb_printer";
import { logWebUsbError } from "../../app/utils/webusb_log";

/**
 * Bouton « Connect USB-printer » : appaire un device WebUSB, y imprime une
 * page de test ESC/POS puis crée / met a jour la fiche pos.printer et la lie
 * a la caisse courante. Reutilise par la vue fiche imprimante (Task 5) via
 * `pickAndRegister(record)`.
 */
export class ConnectUsbPrinter extends Component {
    static template = `usb_protocole.ConnectUsbPrinter`;
    props = useProps(standardWidgetProps);

    setup() {
        super.setup();
        this.notification = usePlugin(NotificationPlugin);
        this.orm = useService("orm");
        this.loading = signal(false);
    }

    /**
     * HTTPS et WebUSB sont requis : sinon notification danger bloquante.
     * @returns {boolean}
     */
    checkCompatible() {
        if (!window.isSecureContext) {
            this.notification.add(
                _t("Connecting a USB printer directly requires you to access Odoo via HTTPS."),
                { type: "danger" }
            );
            return false;
        }
        if (!navigator.usb) {
            this.notification.add(
                _t(
                    "Your browser does not support connecting a USB printer directly. Only Chrome-based desktop browsers are supported."
                ),
                { type: "danger" }
            );
            return false;
        }
        return true;
    }

    /**
     * Si plusieurs devices deja autorises partagent la meme identite
     * (vid/pid + numero de serie), le dernier a ete pris : prevenir
     * l'utilisateur.
     * @param {{vendorId: string|null, productId: string|null,
     *   serial: string|boolean}} identity
     */
    async notifyAmbiguity(identity) {
        const authorized = await WebUsbEscposDevice.getAuthorized();
        const identical = authorized.filter((candidate) =>
            WebUsbEscposDevice.matchPrinterRecord(
                {
                    usb_vendor_id: identity.vendorId,
                    usb_product_id: identity.productId,
                    usb_serial: identity.serial,
                },
                WebUsbEscposDevice.identity(candidate)
            )
        );
        if (identical.length > 1) {
            this.notification.add(
                _t("Several identical USB printers are authorized. The last one was used."),
                { type: "warning" }
            );
        }
    }

    notifyPrintResult({ status, error }) {
        if (status === "printed") {
            this.notification.add(_t("Test print sent."), { type: "success" });
        } else if (status === "not_paired") {
            this.notification.add(_t("Printer not paired on this browser."), { type: "warning" });
        } else if (status === "not_compatible") {
            this.notification.add(
                _t("The selected device is not compatible with Odoo."),
                { type: "danger" }
            );
        } else {
            this.notification.add(_t("Failed to open the USB printer.") + (error ? ` ${error}` : ""), {
                type: "danger",
            });
        }
    }

    async notifySaved(printerId) {
        // En Odoo 20, record.data.<many2one> est un objet {id, display_name}
        // (ou false) : extraire l'id defensivement avant de tester.
        const configValue = this.props.record.data.pos_config_id;
        const configId = typeof configValue === "object" ? configValue?.id : configValue;
        if (configId && configId > 0) {
            await this.orm.write("pos.config", [configId], {
                receipt_printer_ids: [[4, printerId]],
            });
            this.notification.add(_t("USB printer saved."), { type: "success" });
        } else {
            this.notification.add(
                _t("USB printer saved. To link it to a Point of Sale, add it via Receipt Printers."),
                { type: "info" }
            );
        }
    }

    /**
     * Appaire un device, imprime la page de test puis enregistre ou met a
     * jour la fiche imprimante.
     * @param {object|null} record fiche pos.printer (Task 5) ; null = reglages.
     * @returns {Promise<{ok: boolean, printerId?: number,
     *   status: "printed"|"not_compatible"|"open_failed"|"not_paired",
     *   error?: string}>}
     */
    /**
     * Journalise une erreur d'appairage/impression (fire-and-forget) et
     * construit l'echec a retourner par `pickAndRegister`.
     * @param {string} status
     * @param {string|undefined} error
     * @param {{vendorId: string|null, productId: string|null,
     *   productName: string|boolean}} identity
     * @returns {{ok: boolean, status: string, error?: string}}
     */
    logPairingError(status, error, identity) {
        logWebUsbError("pair", {
            printer: identity?.productName || "",
            status,
            error,
            vendorId: identity?.vendorId,
            productId: identity?.productId,
        });
        return error ? { ok: false, status, error } : { ok: false, status };
    }

    async pickAndRegister(record = null) {
        const device = await WebUsbEscposDevice.request();
        if (!device) {
            // Echec d'appairage (WebUSB absent ou popup refusee).
            logWebUsbError("pair", { status: "not_paired" });
            this.notification.add(_t("No device was selected."), { type: "warning" });
            return { ok: false, status: "not_paired" };
        }
        const identity = WebUsbEscposDevice.identity(device);
        await this.notifyAmbiguity(identity);

        // En Odoo 20, `record` est un Record OWL reactif : l'acces est
        // `record.data.name` (comme test_epos natif), pas `record.name`.
        // L'objet ephemere ne sert qu'a l'impression ; le Record reactif
        // reste seul passage a l'update ci-dessous.
        const ephemeral = record
            ? { name: record.data.name }
            : {
                name: identity.productName || "Printer USB",
                usb_vendor_id: identity.vendorId,
                usb_product_id: identity.productId,
                usb_serial: identity.serial,
            };
        const result = await printTestPage(ephemeral, { device });
        this.notifyPrintResult(result);
        if (result.status !== "printed") {
            return this.logPairingError(result.status, result.error, identity);
        }

        if (record) {
            record.update({
                usb_vendor_id: identity.vendorId,
                usb_product_id: identity.productId,
                usb_serial: identity.serial,
                usb_product_name: identity.productName,
            });
            return { ok: true, printerId: record.resId, status: "printed" };
        }

        // Un echec RPC doit rester une notification explicite, jamais un
        // dialogue d'erreur Odoo (contrainte globale du plan).
        let printerId;
        try {
            const matches = await this.orm.searchRead(
                "pos.printer",
                [
                    ["printer_type", "=", "usb"],
                    ["usb_vendor_id", "=", identity.vendorId],
                    ["usb_product_id", "=", identity.productId],
                ],
                ["usb_vendor_id", "usb_product_id", "usb_serial", "usb_product_name"]
            );
            const existing = matches.find((match) =>
                WebUsbEscposDevice.matchPrinterRecord(match, identity)
            );
            if (existing) {
                await this.orm.write("pos.printer", [existing.id], {
                    usb_serial: identity.serial,
                    usb_product_name: identity.productName,
                });
                printerId = existing.id;
            } else {
                printerId = await this.orm.create("pos.printer", {
                    name: identity.productName || "Printer USB",
                    use_type: "receipt",
                    printer_type: "usb",
                    usb_vendor_id: identity.vendorId,
                    usb_product_id: identity.productId,
                    usb_serial: identity.serial,
                    usb_product_name: identity.productName,
                });
            }
            await this.notifySaved(printerId);
        } catch (error) {
            this.notification.add(
                _t("Failed to save the USB printer.") + (error ? ` ${String(error)}` : ""),
                { type: "danger" }
            );
            return this.logPairingError(
                "open_failed",
                String(error),
                identity
            );
        }
        return { ok: true, printerId, status: "printed" };
    }

    async onClick() {
        if (!this.checkCompatible()) {
            return;
        }
        this.loading.set(true);
        try {
            await this.pickAndRegister(null);
        } finally {
            this.loading.set(false);
        }
    }
}

registry.category("view_widgets").add("usb_protocole.connect_usb_printer", {
    component: ConnectUsbPrinter,
});
