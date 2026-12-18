{
    'name': 'POS USB Printer',
    'version': '20.0.3.0.0',
    'category': 'Sales/Point of Sale',
    'author': 'Jcwad - Sicalait',
    'license': 'LGPL-3',
    'depends': ['point_of_sale'],
    'data': [
        'views/res_config_settings_views.xml',
        'views/pos_printer_views.xml',
    ],
    'assets': {
        'web.assets_backend': [
            # le glob doit exclure le chemin POS : les fichiers app/plugins/
            # et app/utils/usb_printer.js dépendent de @point_of_sale (non
            # chargé dans le webclient backend → page blanche au démarrage).
            'usb_protocole/static/src/**/*',
            ('remove', 'usb_protocole/static/src/app/plugins/pos_ticket_printer_plugin.js'),
            ('remove', 'usb_protocole/static/src/app/utils/usb_printer.js'),
        ],
        'point_of_sale._assets_pos': [
            'usb_protocole/static/src/app/utils/webusb_log.js',
            'usb_protocole/static/src/app/utils/webusb_printer.js',
            'usb_protocole/static/src/app/utils/usb_printer.js',
            'usb_protocole/static/src/app/plugins/pos_ticket_printer_plugin.js',
        ],
        'web.assets_unit_tests': [
            'usb_protocole/static/tests/**/*',
        ],
    },
}
