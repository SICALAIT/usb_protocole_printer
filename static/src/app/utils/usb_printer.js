/**
 * Adaptateur d'impression pour les imprimantes tickets USB (ESC/POS),
 * branché sur le BasePrinter natif du POS : le plugin natif
 * PosTicketPrinterPlugin appelle print(finalImage), openCashbox() et
 * getStyle() sur printer._instance — voir
 * static/src/app/plugins/pos_ticket_printer_plugin.js (patch).
 *
 * Le dithering Floyd-Steinberg est recopie fidelement du canvasToRaster
 * natif (point_of_sale epson_printer.js) pour rendre les tickets exactement
 * comme sur les imprimantes ePoS.
 */

import { BasePrinter } from "@point_of_sale/app/utils/printer/base_printer";
import { _t } from "@web/core/l10n/translation";
import { WebUsbEscposDevice } from "./webusb_printer";
import { logWebUsbError } from "./webusb_log";

/** Codes d'erreur remontes dans sendPrintingJob / openCashbox. */
const ERROR_NOT_PAIRED = "NOT_PAIRED";
const ERROR_NOT_COMPATIBLE = "NOT_COMPATIBLE";
const ERROR_WRITE_FAILED = "WRITE_FAILED";

/** Ouverture du tiroir-caisse : ESC p m=0 t1=25 t2=250 (impulsion ~50 ms). */
const CASHDRAWER_FRAME = [0x1b, 0x70, 0x00, 0x19, 0xfa];

/** Debut du job image : init (ESC @) puis centrage (ESC a 1), a la maniere
 *  du `align: "center"` du flux ePOS natif. */
const PRINT_JOB_HEADER = [0x1b, 0x40, 0x1b, 0x61, 0x01];

/** Fin du job image : 4 LF d'espacement puis coupe partielle (GS V 1),
 *  comme le `cut type="feed"` du processCanvas natif. */
const PRINT_JOB_FOOTER = [0x0a, 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x01];

/**
 * Transforme un canvas en image raster ESC/POS monochrome : en-tete
 * "GS v 0" (0x1d 0x76 0x30 0x00 — m=0 : mode normal 1:1, l'echelle est
 * fixe), taille en octets (xL xH yL yH), puis les donnees bit-packed (1
 * octet = 8 points par ligne, noir = bit a 1, le pixel x=0 est le bit 7 du
 * premier octet de la ligne).
 *
 * @param {HTMLCanvasElement} canvas
 * @returns {Uint8Array}
 */
export function canvasToEscposRaster(canvas) {
    const imageData = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    const pixels = imageData.data;
    const width = imageData.width;
    const height = imageData.height;
    const errors = Array.from(Array(width), (_) => Array(height).fill(0));
    const rasterData = new Array(width * height).fill(0);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let oldColor, newColor;

            // Compute grayscale level. Those coefficients were found online
            // as R, G and B have different impacts on the darkness
            // perception (e.g. pure blue is darker than red or green).
            const idx = (y * width + x) * 4;
            oldColor = pixels[idx] * 0.299 + pixels[idx + 1] * 0.587 + pixels[idx + 2] * 0.114;

            // Propagate the error from neighbor pixels
            oldColor += errors[x][y];
            oldColor = Math.min(255, Math.max(0, oldColor));

            if (oldColor < 128) {
                // This pixel should be black
                newColor = 0;
                rasterData[y * width + x] = 1;
            } else {
                // This pixel should be white
                newColor = 255;
                rasterData[y * width + x] = 0;
            }

            // Propagate the error to the following pixels, based on
            // Floyd-Steinberg dithering.
            const error = oldColor - newColor;
            if (error) {
                if (x < width - 1) {
                    // Pixel on the right
                    errors[x + 1][y] += (7 / 16) * error;
                }
                if (x > 0 && y < height - 1) {
                    // Pixel on the bottom left
                    errors[x - 1][y + 1] += (3 / 16) * error;
                }
                if (y < height - 1) {
                    // Pixel below
                    errors[x][y + 1] += (5 / 16) * error;
                }
                if (x < width - 1 && y < height - 1) {
                    // Pixel on the bottom right
                    errors[x + 1][y + 1] += (1 / 16) * error;
                }
            }
        }
    }

    // Largeur d'une ligne en octets (paddee si le canvas n'est pas multiple
    // de 8) ; le format GS v 0 attend m (0x00 : mode normal 1:1), puis
    // xL xH yL yH.
    const bytesPerLine = Math.ceil(width / 8);
    const bytes = new Uint8Array(8 + bytesPerLine * height);
    bytes.set([
        0x1d, 0x76, 0x30, 0x00,
        bytesPerLine & 0xff, (bytesPerLine >> 8) & 0xff,
        height & 0xff, (height >> 8) & 0xff,
    ]);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (rasterData[y * width + x]) {
                bytes[8 + y * bytesPerLine + (x >> 3)] |= 0x80 >> (x & 7);
            }
        }
    }
    return bytes;
}

export class UsbPrinter extends BasePrinter {
    setup({ printer } = {}) {
        super.setup(...arguments);
        // Identite USB de l'imprimante (rapprochement avec les devices
        // autorises du navigateur) ; le style (getStyle) est le natif.
        this.usb_vendor_id = printer.usb_vendor_id;
        this.usb_product_id = printer.usb_product_id;
        this.usb_serial = printer.usb_serial;
        this.usb_product_name = printer.usb_product_name;
    }

    /**
     * Cherche, parmi les devices autorises par le navigateur, celui qui
     * correspond a la fiche pos.printer de cette instance. On garde le
     * "dernier trouve", comme la page de test (printTestPage).
     *
     * @returns {Promise<USBDevice|null>}
     */
    async findDevice() {
        const authorized = await WebUsbEscposDevice.getAuthorized();
        const record = {
            usb_vendor_id: this.usb_vendor_id,
            usb_product_id: this.usb_product_id,
            usb_serial: this.usb_serial,
        };
        const matched = authorized.filter((device) =>
            WebUsbEscposDevice.matchPrinterRecord(record, WebUsbEscposDevice.identity(device))
        );
        return matched.length ? matched[matched.length - 1] : null;
    }

    /**
     * Ouvre un device adapte (endpoint bulk "out"), le laisse ouvert pour
     * l'ecriture, ou en renvoie null si l'ouverture echoue.
     *
     * @param {USBDevice} device
     * @returns {Promise<boolean>}
     */
    async openDevice(device) {
        try {
            return await WebUsbEscposDevice.open(device);
        } catch {
            // open() ferme deja le device si le claim echoue apres l'open.
            return false;
        }
    }

    /**
     * Journalise fire-and-forget un echec d'impression/tiroir cote serveur
     * (action "print"), sans jamais toucher ni au resultat ni au device.
     *
     * @param {string} status code d'echec (NOT_PAIRED, WRITE_FAILED, ...)
     * @param {string} [error] detail (message d'erreur, ...)
     */
    logFailure(status, error = "") {
        if (status) {
            logWebUsbError("print", {
                printer: this.name,
                status,
                error,
                vendorId: this.usb_vendor_id,
                productId: this.usb_product_id,
            });
        }
    }

    /**
     * @override
     */
    async sendPrintingJob(img) {
        try {
            const device = await this.findDevice();
            if (!device) {
                this.logFailure(ERROR_NOT_PAIRED, "No matching USB device");
                return { result: false, errorCode: ERROR_NOT_PAIRED, canRetry: true };
            }
            if (!(await this.openDevice(device))) {
                this.logFailure(ERROR_NOT_COMPATIBLE, "USB open/claim failed");
                return { result: false, errorCode: ERROR_NOT_COMPATIBLE, canRetry: true };
            }
            let result;
            try {
                // Job complete : init + centrage + raster, puis 4 LF
                // d'espacement et la coupe partielle (un second write est
                // acceptable, la surface ecrite complete est testee).
                const raster = canvasToEscposRaster(img);
                await WebUsbEscposDevice.write(
                    device,
                    new Uint8Array([...PRINT_JOB_HEADER, ...raster])
                );
                await WebUsbEscposDevice.write(device, new Uint8Array(PRINT_JOB_FOOTER));
                result = { result: true };
            } catch (error) {
                this.logFailure(ERROR_WRITE_FAILED, String(error));
                result = { result: false, errorCode: ERROR_WRITE_FAILED, canRetry: true };
            } finally {
                try {
                    await device.close();
                } catch {
                    // Un echec de close ne doit pas masquer le resultat reel.
                }
            }
            return result;
        } catch (error) {
            // Chemin inattendu (les echecs reels sont traites ci-dessus) :
            // echec propre, jamais d'exception sortante.
            this.logFailure("UNKNOWN", String(error));
            return { result: false, errorCode: "UNKNOWN", canRetry: true };
        }
    }

    /**
     * Ouvre le tiroir-caisse via l'imprimante (frame ESC p), uniquement si
     * l'option use_cashdrawer est activee sur la fiche.
     *
     * @override
     */
    async openCashbox() {
        if (!this.use_cashdrawer) {
            return false;
        }
        try {
            const device = await this.findDevice();
            if (!device) {
                this.logFailure(ERROR_NOT_PAIRED, "No matching USB device (cashdrawer)");
                return false;
            }
            if (!(await this.openDevice(device))) {
                this.logFailure(ERROR_NOT_COMPATIBLE, "USB open/claim failed (cashdrawer)");
                return false;
            }
            try {
                await WebUsbEscposDevice.write(device, new Uint8Array(CASHDRAWER_FRAME));
                return true;
            } catch (error) {
                // L'echec de punch est journalise (WRITE_FAILED) puis
                // laisse filer vers le catch englobant (comportement
                // conserve : retour false, pas de double log).
                this.logFailure(ERROR_WRITE_FAILED, String(error));
                throw error;
            } finally {
                try {
                    await device.close();
                } catch {
                    // close() best-effort.
                }
            }
        } catch {
            return false;
        }
    }

    /**
     * @override
     */
    getResultsError(printResult) {
        // Le plugin natif passe l'objet resultat ; on accepte aussi le code
        // d'erreur seul (la forme breve utilisee par la convention du plan).
        const errorCode =
            typeof printResult === "string" ? printResult : printResult?.errorCode;
        let message;
        if (errorCode === ERROR_NOT_PAIRED) {
            message = _t(
                "Imprimante non appairée sur ce navigateur. Connectez-la via le bouton USB Printer."
            );
        } else if (errorCode === "EPTR_REC_EMPTY") {
            // Code reserve au retour d'état papier (raster data "empty") ;
            // la couche USB n'en émet pas aujourd'hui.
            message = _t("Il semble que l'imprimante manque de papier.");
        } else {
            message = _t("Une erreur inconnue s'est produite : %s", errorCode ?? "");
        }

        return {
            successful: false,
            errorCode: errorCode,
            message: {
                title: _t("Échec de l'impression"),
                body: message,
            },
            canRetry: printResult?.canRetry || false,
        };
    }
}
