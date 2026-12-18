/**
 * Journalisation fire-and-forget des erreurs WebUSB vers le serveur
 * (route /usb_protocole/log, WARNING odoo.addons.usb_protocole).
 *
 * Jamais d'exception, jamais de notification en plus : si l'appel echoue
 * (hors ligne, session expiree...), on ignore silencieusement — le log
 * serveur est un diagnostique best-effort, pas une fonctionnalite visible.
 */

import { rpc } from "@web/core/network/rpc";

const MAX_LENGTH = 1000;

/**
 * Tronque une valeur en chaine seche pour le payload.
 * @param {string|number|boolean|null|undefined} value
 * @returns {string}
 */
const clip = (value) => {
    const text = value == null || value === false ? "" : String(value);
    return text.slice(0, MAX_LENGTH);
};

/**
 * Poste silencieusement une erreur WebUSB au serveur.
 * @param {"pair"|"test"|"print"} action
 * @param {{printer?: string, status?: string, error?: string,
 *   vendorId?: string|null, productId?: string|null}} [details]
 */
export function logWebUsbError(action, details = {}) {
    try {
        rpc("/usb_protocole/log", {
            printer: clip(details.printer),
            action,
            status: clip(details.status),
            error: clip(details.error),
            vendor_id: clip(details.vendorId),
            product_id: clip(details.productId),
        }).catch(() => {
            // Le log est best-effort ; un refus (401/500...) reste muet.
        });
    } catch {
        // rpc peut lancer de maniere synchrone : pareil, rien ne remonte.
    }
}
