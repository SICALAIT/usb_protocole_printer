import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { ConnectUsbPrinter } from "./connect_usb_printer";

/**
 * Forme la fiche pos.printer (vue formulaire, groupe USB du mode « usb ») :
 * re-appaire un device WebUSB sur la fiche courante. Reutilise toute la
 * logique de `ConnectUsbPrinter` (checkCompatible + pickAndRegister, qui fait
 * deja le record.update des champs usb_* sur la fiche) et n'ajoute que le
 * mapping de notification du resultat. Fichier choisi « sibling » plutot que
 * dans connect_usb_printer.js : une responsabilite par fichier (ruling
 * Task 3 : meme dossier, famille connect_usb_printer).
 */
export class ConnectUsbPrinterForm extends ConnectUsbPrinter {
    static template = `usb_protocole.ConnectUsbPrinterForm`;

    async onClick() {
        if (!this.checkCompatible()) {
            return;
        }
        this.notification.add(
            _t("Choose your USB printer in the browser window. A test page will be printed on it."),
            { type: "info" }
        );
        this.loading.set(true);
        try {
            const result = await this.pickAndRegister(this.props.record);
            // Mapping des statuts du contrat Task 3 : `printed` = succes ;
            // `not_paired` = l'utilisateur n'a rien selectionne (warning) ;
            // tout le reste (dont `open_failed`, echec RPC reutilise comme
            // cle la plus proche) = echec generique sans affirmer un probleme
            // d'ouverture du device.
            if (result.status === "printed") {
                this.notification.add(_t("USB printer paired."), { type: "success" });
            } else if (result.status === "not_paired") {
                this.notification.add(_t("USB printer not paired."), { type: "warning" });
            } else {
                this.notification.add(
                    _t("USB printer not paired.") + (result.error ? ` ${result.error}` : ""),
                    { type: "danger" }
                );
            }
        } finally {
            this.loading.set(false);
        }
    }
}

registry.category("view_widgets").add("usb_protocole.connect_usb_printer_form", {
    component: ConnectUsbPrinterForm,
});
