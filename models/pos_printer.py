# Part of Odoo. See LICENSE file for full copyright and licensing details.
from odoo import _, api, fields, models
from odoo.exceptions import ValidationError


class PosPrinter(models.Model):
    _inherit = 'pos.printer'

    printer_type = fields.Selection(
        selection_add=[('usb', 'USB')],
        ondelete={'usb': 'set default'},
    )
    usb_vendor_id = fields.Char(
        'USB Vendor ID',
        help=("Identifiant matériel de l'imprimante appairée"
               " (Vendor/Product ID, numéro de série) — sert à retrouver automatiquement"
               " l'imprimante à l'ouverture de la caisse."),
    )
    usb_product_id = fields.Char(
        'USB Product ID',
        help=("Identifiant matériel de l'imprimante appairée"
               " (Vendor/Product ID, numéro de série) — sert à retrouver automatiquement"
               " l'imprimante à l'ouverture de la caisse."),
    )
    usb_serial = fields.Char(
        'USB Serial Number',
        help=("Identifiant matériel de l'imprimante appairée"
               " (Vendor/Product ID, numéro de série) — sert à retrouver automatiquement"
               " l'imprimante à l'ouverture de la caisse."),
    )
    usb_product_name = fields.Char(
        'USB Product Name',
        help=("Nom du produit renvoyé par le device USB (affichage)."),
    )

    @api.constrains('printer_type', 'use_type')
    def _constrains_usb_printer(self):
        for record in self:
            if record.printer_type == 'usb' and record.use_type != 'receipt':
                raise ValidationError(_("USB printers can only be used as Receipt printers."))

    @api.model
    def _load_pos_data_fields(self, config):
        return super()._load_pos_data_fields(config) + [
            'usb_vendor_id',
            'usb_product_id',
            'usb_serial',
            'usb_product_name',
        ]
