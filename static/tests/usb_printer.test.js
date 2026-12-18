import { describe, expect, test } from "@odoo/hoot";
import { patchWithCleanup } from "@web/../tests/web_test_helpers";

import { PosTicketPrinterPlugin } from "@point_of_sale/app/plugins/pos_ticket_printer_plugin";
import { canvasToEscposRaster, UsbPrinter } from "../src/app/utils/usb_printer";
import "../src/app/plugins/pos_ticket_printer_plugin";
import { FakeUsbDevice, FakeUsbEndpoint, FakeUsbInterface } from "./fake_usb_device";

describe.current.tags("headless");

const PRINTER = {
    id: 7,
    name: "POS-80",
    printer_type: "usb",
    paper_size: 80,
    usb_vendor_id: "0x0483",
    usb_product_id: "0x1234",
    usb_serial: false,
    usb_product_name: false,
    use_cashdrawer: true,
};

const bulkDevice = () =>
    new FakeUsbDevice({
        vendorId: 1155,
        productId: 4660,
        serialNumber: "SN1",
        productName: "POS-80",
        interfaces: [
            new FakeUsbInterface({
                interfaceNumber: 0,
                interfaceClass: 0xff,
                endpoints: [new FakeUsbEndpoint({ endpointNumber: 1, type: "bulk", direction: "out" })],
            }),
        ],
    });

/**
 * Canvas factice : pixels (ou non) noirs (rvb 0,0,0) sur fond blanc (255),
 * via getImageData(0, 0, w, h) comme le canvas natif.
 */
const fakeCanvas = (width, height, isBlack) => ({
    width,
    height,
    getContext: () => ({
        getImageData: (_x, _y, w, h) => {
            const data = new Uint8ClampedArray(w * h * 4).fill(255);
            for (let py = 0; py < h; py++) {
                for (let px = 0; px < w; px++) {
                    if (isBlack(px, py)) {
                        const index = (py * w + px) * 4;
                        data[index] = 0;
                        data[index + 1] = 0;
                        data[index + 2] = 0;
                    }
                }
            }
            return { width: w, height: h, data };
        },
    }),
});

test("canvasToEscposRaster encodes a GS v 0 raster (dithering, bit-packed)", () => {
    // Canvas 16x2 : ligne 1 -> les 4 premiers pixels noirs, ligne 2 -> les 8
    // premiers pixels noirs, le reste blanc (noir pur : le dithering ne
    // propage aucune erreur, le rendu attendu est deterministe).
    const canvas = fakeCanvas(16, 2, (x, y) => (y === 0 ? x < 4 : x < 8));
    const raster = canvasToEscposRaster(canvas);

    // Header GS v 0 (1d 76 30 00 — m=0, mode normal 1:1) + largeur (2
    // octets/ligne) + hauteur (2 lignes) + 4 octets de data bit-packed
    // (le noir = bit a 1).
    expect(Array.from(raster)).toEqual([
        0x1d, 0x76, 0x30, 0x00,
        0x02, 0x00,
        0x02, 0x00,
        0xf0, 0x00,
        0xff, 0x00,
    ]);
});

test("sendPrintingJob returns NOT_PAIRED when no authorized device matches", async () => {
    const otherDevice = new FakeUsbDevice({
        vendorId: 0x04b8,
        productId: 0x0202,
        interfaces: [new FakeUsbInterface({ endpoints: [new FakeUsbEndpoint({})] })],
    });
    patchWithCleanup(navigator, { usb: { getDevices: async () => [otherDevice] } });

    const printer = new UsbPrinter({ printer: { ...PRINTER } });
    const canvas = fakeCanvas(16, 2, () => false);
    const result = await printer.sendPrintingJob(canvas);

    expect(result).toEqual({ result: false, errorCode: "NOT_PAIRED", canRetry: true });
    // Aucun device ne doit etre ouvert ni ferme.
    expect(otherDevice.closeCount).toBe(0);
    expect(otherDevice.opened).toBe(false);
});

test("sendPrintingJob writes init + centered raster, then feed + cut, and closes", async () => {
    const device = bulkDevice();
    patchWithCleanup(navigator, { usb: { getDevices: async () => [device] } });

    const printer = new UsbPrinter({ printer: { ...PRINTER } });
    const canvas = fakeCanvas(16, 2, (x, y) => (y === 0 ? x < 4 : x < 8));
    const result = await printer.sendPrintingJob(canvas);

    expect(result).toEqual({ result: true });
    // Surface écrite complète du job : 1re écriture = init (ESC @) +
    // centrage (ESC a 1) + header + raster ; 2e écriture = 4 LF
    // d'espacement + coupe partielle (GS V 1).
    expect(device.sent).toEqual([
        [
            0x1b, 0x40, 0x1b, 0x61, 0x01,
            0x1d, 0x76, 0x30, 0x00,
            0x02, 0x00,
            0x02, 0x00,
            0xf0, 0x00,
            0xff, 0x00,
        ],
        [0x0a, 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x01],
    ]);
    expect(device.closeCount).toBe(1);
    expect(device.opened).toBe(false);
});

test("createPrinterInstance patches usb to UsbPrinter and keeps super for others", async () => {
    const plugin = Object.create(PosTicketPrinterPlugin.prototype);

    const usbInstance = await plugin.createPrinterInstance({ ...PRINTER });
    expect(usbInstance instanceof UsbPrinter).toBe(true);
    expect(usbInstance.usb_vendor_id).toBe("0x0483");
    // Le style natif (getStyle herite de BasePrinter) doit rester dispo :
    // setIframeSizeFromPrinter l'appelle sur printer._instance.
    expect(usbInstance.getStyle()).toEqual({ fontSize: 22, maxWidth: 512 });

    const epsonInstance = await plugin.createPrinterInstance({
        id: 1,
        name: "EPOS",
        printer_type: "epson_epos",
        printer_ip: "1.2.3.4",
        paper_size: 80,
    });
    expect(epsonInstance instanceof UsbPrinter).toBe(false);
    expect(epsonInstance.printer_ip).toBe("1.2.3.4");

    const unknownInstance = await plugin.createPrinterInstance({
        id: 2,
        name: "?",
        printer_type: "other",
    });
    expect(unknownInstance).toBe(false);
});

test("openCashbox sends the ESC p frame only when use_cashdrawer is set", async () => {
    const deviceWith = bulkDevice();
    patchWithCleanup(navigator, { usb: { getDevices: async () => [deviceWith] } });

    const printerWith = new UsbPrinter({ printer: { ...PRINTER, use_cashdrawer: true } });
    expect(await printerWith.openCashbox()).toBe(true);
    expect(deviceWith.sent).toEqual([[0x1b, 0x70, 0x00, 0x19, 0xfa]]);
    expect(deviceWith.closeCount).toBe(1);

    const printerWithout = new UsbPrinter({ printer: { ...PRINTER, use_cashdrawer: false } });
    expect(await printerWithout.openCashbox()).toBe(false);
    // Aucune ecriture supplementaire : la frame n'est envoyee que si
    // use_cashdrawer est actif (le device n'est rouvert ni ecrit).
    expect(deviceWith.sent.length).toBe(1);
});

test("getResultsError reports an unpaired printer for NOT_PAIRED", () => {
    const printer = new UsbPrinter({ printer: { ...PRINTER } });
    const result = printer.getResultsError({ errorCode: "NOT_PAIRED", canRetry: true });
    expect(result.successful).toBe(false);
    expect(String(result.message.body)).toContain("non appairée");
    expect(result.canRetry).toBe(true);
});
