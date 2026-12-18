import logging

from odoo.http import Controller, route

_logger = logging.getLogger("odoo.addons.usb_protocole")

# Action remontee par le client ; tout autre contenu est rejete (payload
# minimiquement valide, jamais d'exception sortante).
USB_LOG_ACTIONS = ("pair", "test", "print")
MAX_FIELD_LENGTH = 200
MAX_ERROR_LENGTH = 1000


def _sanitize(value, max_length):
    """Chaine seche pour le log : None/False -> vide, reste en chaine tronquee."""
    if value is None or value is False:
        return ""
    if not isinstance(value, str):
        value = str(value)
    return value[:max_length]


def log_usb_error(payload):
    """Journalise (WARNING) une erreur WebUSB remontee par le client.

    Best-effort et fail-silent : un payload invalide est accepte avec
    valeurs vides, et aucune exception ne remonte jamais au client.
    @param {dict|None} payload {printer?, action, status, error?,
        vendor_id?, product_id?}
    @returns {bool} True (toujours).
    """
    try:
        action = payload.get("action")
        if action not in USB_LOG_ACTIONS:
            # Payload minimally valide : seulement les actions connues
            # sont journalisees avec leur valeur.
            action = "unknown"
        _logger.warning(
            "USB Printer %s: %s status=%s error=%s device=(%s,%s)",
            _sanitize(payload.get("printer"), MAX_FIELD_LENGTH),
            action,
            _sanitize(payload.get("status"), MAX_FIELD_LENGTH),
            _sanitize(payload.get("error"), MAX_ERROR_LENGTH),
            _sanitize(payload.get("vendor_id"), MAX_FIELD_LENGTH),
            _sanitize(payload.get("product_id"), MAX_FIELD_LENGTH),
        )
    except Exception:
        # Jamais d'erreur au client : un souci de log reste silencieux.
        _logger.debug("usb_protocole: payload de log WebUSB invalide", exc_info=True)
    return True


class UsbProtocoleLog(Controller):
    """Reception fire-and-forget des erreurs de connexion/impression WebUSB.

    Sans base : chaque appel est trace au niveau WARNING dans les logs du
    serveur, pour diagnostiquer les echecs appairage/test/impression vus
    depuis les caisses (voir COMPTE_RENDU, suivi materiel).
    """

    @route("/usb_protocole/log", type="json", auth="user")
    def usb_protocole_log(self, **params):
        return log_usb_error(params or {})
