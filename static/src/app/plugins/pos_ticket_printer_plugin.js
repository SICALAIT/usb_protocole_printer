/**
 * Patch du plugin natif des tickets : le type "usb" obtient un adaptateur
 * UsbPrinter (imprimante de tickets USB ESC/POS via le navigateur), tous les
 * autres types passent par le createPrinterInstance natif (epson_epos ->
 * Zebra/Epson, les types inconnus -> false) sans modification :
 * https://github.com/odoo/odoo/blob/master/addons/point_of_sale/static/src/app/plugins/pos_ticket_printer_plugin.js
 *
 * L'instance est TOUJOURS creee pour le type "usb" (jamais false), meme si
 * le device n'est pas encore appaire : sendPrintingJob produit alors un
 * echec propre ({result: false, errorCode: NOT_PAIRED}).
 */

import { patch } from "@web/core/utils/patch";
import { PosTicketPrinterPlugin } from "@point_of_sale/app/plugins/pos_ticket_printer_plugin";
import { UsbPrinter } from "../utils/usb_printer";

patch(PosTicketPrinterPlugin.prototype, {
    async createPrinterInstance(printer) {
        if (printer.printer_type === "usb") {
            return new UsbPrinter({ printer });
        }
        return await super.createPrinterInstance(...arguments);
    },
});
