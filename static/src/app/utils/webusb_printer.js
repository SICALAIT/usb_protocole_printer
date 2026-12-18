/**
 * Couche device WebUSB pour imprimantes tickets USB (ESC/POS).
 *
 * Toutes les methodes sont statiques : la classe sert d'espace de nommage
 * (comme un utilitaire), aucun etat d'instance n'est requis. Le numero de
 * l'endpoint bulk "out" decouvert dans open() est memoise par device via
 * un WeakMap (pas de fuite memoire, pas de variable de module mutable).
 */

const BULK_OUT_ENDPOINT_NUMBER = new WeakMap();

/** @param {number|null|undefined} value @returns {string|null} */
const hex = (value) => {
    if (!Number.isInteger(value)) {
        return null;
    }
    return "0x" + value.toString(16).toLowerCase().padStart(4, "0");
};

/**
 * Normalise un identifiant USB stocke ('0x0483', '0483' ou 1155) en entier.
 * @param {string|number|null|false|undefined} value
 * @returns {number|null}
 */
const parseHex = (value) => {
    if (value === null || value === undefined || value === false || value === "") {
        return null;
    }
    const num = typeof value === "number" ? value : parseInt(String(value).trim().toLowerCase(), 16);
    return Number.isInteger(num) ? num : null;
};

/**
 * @param {USBDevice} device
 * @returns {Array} endpoints disponibles sur l'interface (structure WebUSB
 *          reelle : endpoints sur alternates[0] ; faux device : direct).
 */
const getInterfaceEndpoints = (intf) => intf.endpoints || intf.alternates?.[0]?.endpoints || [];

export class WebUsbEscposDevice {
    /**
     * Demande a l'utilisateur un device via la popup de pairage WebUSB.
     * @returns {Promise<USBDevice|null} null si WebUSB absent ou annule.
     */
    static async request() {
        if (!navigator.usb) {
            return null;
        }
        try {
            return await navigator.usb.requestDevice({ filters: [] });
        } catch {
            return null;
        }
    }

    /**
     * Devices deja autorises par le navigateur pour cette origine.
     * @returns {Promise<USBDevice[]>} vide si WebUSB absent.
     */
    static async getAuthorized() {
        if (!navigator.usb) {
            return [];
        }
        try {
            return await navigator.usb.getDevices();
        } catch {
            return [];
        }
    }

    /**
     * Identite d'un device pour le rapprochement avec un pos.printer.
     * @param {USBDevice|null|undefined} device
     * @returns {{vendorId: string|null, productId: string|null,
     *            serial: string|boolean, productName: string|boolean}}
     */
    static identity(device) {
        return {
            vendorId: hex(device?.vendorId),
            productId: hex(device?.productId),
            serial: device?.serialNumber ?? false,
            productName: device?.productName ?? false,
        };
    }

    /**
     * Page de test ESC/POS : init, lignes, 4 LF d'espacement, coupe Papier.
     * Tout le contenu papier est en ASCII pur (la date est construite
     * explicitement, sans toLocaleString qui émet des espaces insécables
     * sous certaines locales).
     * @param {string} printerName
     * @returns {Uint8Array}
     */
    static composeTestPage(printerName) {
        const now = new Date();
        const stamp =
            `${now.getFullYear()}-` +
            `${String(now.getMonth() + 1).padStart(2, "0")}-` +
            `${String(now.getDate()).padStart(2, "0")} ` +
            `${String(now.getHours()).padStart(2, "0")}:` +
            `${String(now.getMinutes()).padStart(2, "0")}`;
        const lines = ["TEST USB PRINTER", printerName, stamp, "CONNEXION OK"];
        const body =
            lines.map((line) => line + "\n").join("") + "\n".repeat(4);
        const bytes = [0x1b, 0x40, ...new TextEncoder().encode(body), 0x1d, 0x56, 0x01];
        return new Uint8Array(bytes);
    }

    /**
     * Un device correspond-il a l'enregistrement pos.printer ? vid et pid
     * sont requis ; le numero de serie n'est verifie que si les deux
     * parties le renseignent tous les deux.
     * @param {{usb_vendor_id?, usb_product_id?, usb_serial?}} record
     * @param {{vendorId: string|null, productId: string|null, serial: string|boolean}} identity
     * @returns {boolean}
     */
    static matchPrinterRecord(record, identity) {
        if (!record || !identity) {
            return false;
        }
        const vendorId = hex(parseHex(record.usb_vendor_id));
        const productId = hex(parseHex(record.usb_product_id));
        if (!vendorId || !productId) {
            return false;
        }
        if (vendorId !== identity.vendorId || productId !== identity.productId) {
            return false;
        }
        if (record.usb_serial && identity.serial && record.usb_serial !== identity.serial) {
            return false;
        }
        return true;
    }

    /**
     * Ouvre le device et claim l'interface qui servira a l'ecriture. Priorite
     * a l'interface classe printer (0x07) exposant un endpoint bulk "out" ;
     * repli sur la premiere interface quelconque en fournissant un. Le
     * numero d'endpoint est memorialise pour write().
     * @param {USBDevice} device
     * @returns {Promise<boolean>} true si une interface exploitable est claimee.
     */
    static async open(device) {
        const interfaces = device?.configuration?.interfaces || [];
        const findBulkOut = (intf) =>
            getInterfaceEndpoints(intf).find(
                (ep) => ep.type === "bulk" && ep.direction === "out"
            );
        // Passe 1 : interface classe printer (0x07) avec bulk out.
        // Passe 2 : premiere interface quelconque avec bulk out.
        const candidates = interfaces.filter((intf) => intf.interfaceClass === 7);
        for (const intf of [...candidates, ...interfaces]) {
            const endpoint = findBulkOut(intf);
            if (!endpoint) {
                continue;
            }
            if (!device.opened) {
                await device.open();
            }
            try {
                await device.claimInterface(intf.interfaceNumber);
            } catch (error) {
                // Un echec de claim apres un open() reussi ne doit pas fuir
                // le device : fermer avant de propager.
                if (device.opened) {
                    try {
                        await device.close();
                    } catch {
                        // close() best-effort ; l'erreur de claim prime.
                    }
                }
                throw error;
            }
            BULK_OUT_ENDPOINT_NUMBER.set(
                device,
                endpoint.endpointNumber ?? (endpoint.address & 0x0f)
            );
            return true;
        }
        return false;
    }

    /**
     * Ecrit des octets sur l'endpoint bulk "out" ouvert par open().
     * @param {USBDevice} device
     * @param {Uint8Array} bytes
     */
    static async write(device, bytes) {
        await device.transferOut(BULK_OUT_ENDPOINT_NUMBER.get(device), bytes);
    }

    /**
     * Imprime la page de test sur une imprimante USB.
     * @param {{name: string, usb_vendor_id?, usb_product_id?, usb_serial?}} printer
     * @param {{device?: USBDevice}} [options]
     * @returns {Promise<{ok: boolean,
     *   status: "printed"|"not_paired"|"not_compatible"|"open_failed",
     *   error?: string}>}
     */
    static async printTestPage(printer, { device } = {}) {
        try {
            let target = device;
            if (!target) {
                const authorized = (await this.getAuthorized()).filter((candidate) =>
                    this.matchPrinterRecord(printer, this.identity(candidate))
                );
                if (!authorized.length) {
                    return { ok: false, status: "not_paired" };
                }
                target = authorized[authorized.length - 1];
            }
            if (!(await this.open(target))) {
                return { ok: false, status: "not_compatible" };
            }
            let result;
            try {
                await this.write(target, this.composeTestPage(printer.name));
                result = { ok: true, status: "printed" };
            } catch (error) {
                result = { ok: false, status: "open_failed", error: String(error) };
            }
            try {
                await target.close();
            } catch {
                // Un echec de close ne doit pas masquer le resultat reel.
            }
            return result;
        } catch (error) {
            return { ok: false, status: "open_failed", error: String(error) };
        }
    }
}

// Délégue vers la statique : en export nommé, la fonction est appelée sans
// récepteur (`this` vaut undefined), il faut donc lui redonner la classe.
export const printTestPage = (...args) => WebUsbEscposDevice.printTestPage(...args);
