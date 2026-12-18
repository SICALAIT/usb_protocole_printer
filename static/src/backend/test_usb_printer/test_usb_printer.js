import { _t } from "@web/core/l10n/translation";
import { TestEPos } from "@point_of_sale/backend/test_epos/test_epos";
import { patch } from "@web/core/utils/patch";
import { printTestPage } from "../../app/utils/webusb_printer";
import { logWebUsbError } from "../../app/utils/webusb_log";

/**
 * Prolonge le Test natif ePoS au type `usb` : la branche ePoS (fetch
 * HTTP/cgi) n'est jamais appelee, on imprime la page de test CONNEXION OK
 * par WebUSB via `printTestPage`. Notifie le statut retourne (printed /
 * not_paired / not_compatible / open_failed), jamais autre chose.
 */
patch(TestEPos.prototype, {
    /**
     * Lit l'identite USB d'une fiche pos.printer (ou de la fiche courante
     * quand printer_id est null).
     * @param {number|null} printer_id
     * @returns {Promise<{id: number|null, name: string, printer_type: string,
     *   usb_vendor_id?: string, usb_product_id?: string, usb_serial?: string,
     *   usb_product_name?: string}>}
     */
    async getPrinterDataUsb(printer_id) {
        if (printer_id) {
            const response = await this.orm.read(
                "pos.printer",
                [printer_id],
                [
                    "name",
                    "printer_type",
                    "usb_vendor_id",
                    "usb_product_id",
                    "usb_serial",
                    "usb_product_name",
                ]
            );
            return response[0];
        }
        const data = this.props.record.data;
        return {
            id: this.props.record.resId || null,
            name: data.name,
            printer_type: data.printer_type,
            usb_vendor_id: data.usb_vendor_id,
            usb_product_id: data.usb_product_id,
            usb_serial: data.usb_serial,
            usb_product_name: data.usb_product_name,
        };
    },

    /**
     * Type usb : page de test WebUSB, rien d'autre. Tout autre type :
     * delegue a l'implementation ePoS d'origine.
     * @param {number|null} printer_id
     */
    async _printTo(printer_id = null) {
        const printer = await this.getPrinterDataUsb(printer_id);
        if (printer.printer_type !== "usb") {
            return super._printTo(...arguments);
        }
        const result = await printTestPage(printer, {});
        if (result.status !== "printed") {
            // Tout echec de test est trace cote serveur (fire-and-forget).
            logWebUsbError("test", {
                printer: printer.name,
                status: result.status,
                error: result.error,
                vendorId: printer.usb_vendor_id,
                productId: printer.usb_product_id,
            });
        }
        if (result.status === "printed") {
            this.notification.add(
                `${printer.name}: ${_t("Connexion OK — page de test imprimée.")}`,
                { type: "success" }
            );
        } else if (result.status === "not_paired") {
            this.notification.add(
                `${printer.name}: ${_t(
                    "Imprimante non appairée sur ce navigateur (connectez-la via le bouton USB Printer)."
                )}`,
                { type: "warning" }
            );
        } else if (result.status === "not_compatible") {
            this.notification.add(
                `${printer.name}: ${_t("Imprimante non compatible.")}` +
                    (result.error ? ` ${result.error}` : ""),
                { type: "danger" }
            );
        } else {
            this.notification.add(
                `${printer.name}: ${_t("Impossible d'ouvrir l'imprimante USB.")}` +
                    (result.error ? ` ${result.error}` : ""),
                { type: "danger" }
            );
        }
    },
});
