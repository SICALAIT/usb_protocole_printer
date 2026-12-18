/**
 * Faux device WebUSB pour les tests hoot, calqué sur le FakeSerialPort
 * de iot_webserial : interfaces paramétrables, open(), close(), claimInterface()
 * et transferOut() qui accumule les octets dans `this.sent`
 * (tableau de tableaux, un par écriture).
 */

/**
 * Faux endpoint USB : type "bulk" | "interrupt", direction "out" | "in".
 */
export class FakeUsbEndpoint {
    constructor({ endpointNumber = 1, type = "bulk", direction = "out" } = {}) {
        this.endpointNumber = endpointNumber;
        this.address = direction === "in" ? 0x80 | endpointNumber : endpointNumber;
        this.type = type;
        this.direction = direction;
    }
}

/**
 * Faux interface USB : interfaceClass + endpoints, plus la structure
 * `alternate`/`alternates` du véritable WebUSB.
 */
export class FakeUsbInterface {
    constructor({ interfaceNumber = 0, interfaceClass = 0xff, endpoints = [] } = {}) {
        this.interfaceNumber = interfaceNumber;
        this.interfaceClass = interfaceClass;
        this.endpoints = endpoints;
        this.alternate = {
            interfaceClass,
            interfaceSubclass: 0,
            interfaceProtocol: 0,
            endpoints,
        };
        this.alternates = [this.alternate];
    }
}

/**
 * Faux USBDevice : identité WebUSB paramétrable + configuration.interfaces.
 */
export class FakeUsbDevice {
    constructor({
        vendorId = 1155,
        productId = 4660,
        serialNumber = "SN1",
        productName = "POS-80",
        interfaces = [],
    } = {}) {
        this.vendorId = vendorId;
        this.productId = productId;
        this.serialNumber = serialNumber;
        this.productName = productName;
        this.configuration = { interfaces };
        this.opened = false;
        this.claimedInterface = null;
        this.closeCount = 0;
        this.sent = [];
    }

    async open() {
        this.opened = true;
    }

    async close() {
        this.opened = false;
        this.claimedInterface = null;
        this.closeCount++;
    }

    async claimInterface(interfaceNumber) {
        this.claimedInterface = interfaceNumber;
    }

    async releaseInterface() {
        this.claimedInterface = null;
    }

    /**
     * @param {number} endpointNumber
     * @param {Uint8Array} data
     */
    async transferOut(endpointNumber, data) {
        this.sent.push([...data]);
        return { status: "ok", bytesWritten: data.byteLength };
    }
}
