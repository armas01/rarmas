"""Statements with invented figures, laid out like the real ones."""


def at(*cells):
    """A line with each text ending (n > 0) or starting (n <= 0) at a column."""
    line = ''
    for col, text in cells:
        start = -col if col <= 0 else col - len(text)
        line = line.ljust(start) + text
    return line


SANTANDER_ACCOUNT = '\n'.join([
    at((-8, 'ANA SOTO PRUEBA'), (-101, 'CTA CTE PESO')),
    at((-101, '0-000-11-22334-4'), (-120, '012 12345678')),
    at((-101, 'CARTOLA'), (-117, 'DESDE'), (-133, 'HASTA'), (-148, 'PAGINA')),
    at((-106, '42'), (-115, '01/12/2026'), (-131, '09/12/2026'), (-149, '1 de  1')),
    at((-26, 'DETALLE DE MOVIMIENTOS'), (-119, 'SALDOS DIARIOS')),
    at((-1, 'FECHA'), (-12, 'SUCURSAL'), (-50, 'DESCRIPCION'), (98, 'N° DCTO'), (118, 'CHEQUES Y OTROS'), (144, 'DEPOSITOS Y OTROS'), (164, 'SALDO')),
    at((-108, 'CARGOS'), (-133, 'ABONOS')),
    at((-0, '02/12'), (-8, 'O.Gerencia'), (-24, '0123456789 TRANSFERENCIA DE    JUAN ROJAS'), (144, '1.250.000')),
    at((-0, '05/12'), (-8, 'O.Gerencia'), (-24, '0123456789 Transf a cuenta otro banco'), (120, '1.200.000'), (172, '60.000')),
    at((-20, 'Resumen de Comisiones')),
    '  INFORMACION DE CUENTA CORRIENTE',
    at((-8, 'SALDO INICIAL'), (-29, 'DEPOSITOS'), (-48, 'OTROS ABONOS'), (-70, 'CHEQUES'), (-90, 'OTROS CARGOS'), (-115, 'IMPUESTOS'), (-141, 'SALDO FINAL')),
    at((21, '10.000'), (38, '0'), (60, '1.250.000'), (77, '0'), (102, '1.200.000'), (124, '0'), (152, '60.000')),
    '  INFORMACION DE LINEA DE CREDITO',
])

# Until September 2026: the plan's name instead of PESO, rows without a document number, and the fees printed twice.
SANTANDER_ACCOUNT_OLD = '\n'.join([
    at((-8, 'SU EJECUTIVO DE CUENTA ES EJECUTIVOS DIGITALES 1 RUT BANCO')),
    at((-8, 'SUCURSAL: SUCURSAL DIGITAL     WWW.EJEMPLO.CL')),
    at((-98, 'CTA CTE PLAN')),
    at((-6, 'ANA SOTO PRUEBA'), (-101, '0-000-11-22334-4'), (-120, '012 12345678')),
    at((-64, '0123-A-B-45'), (-92, 'CARTOLA'), (-113, 'DESDE'), (-132, 'HASTA'), (-151, 'PAGINA')),
    at((-96, '39'), (-111, '31/07/2026'), (-130, '31/08/2026'), (-151, '1 DE  1')),
    at((-25, 'DETALLE DE MOVIMIENTOS'), (-116, 'SALDOS DIARIOS')),
    at((-1, 'FECHA'), (-12, 'SUCURSAL'), (-48, 'DESCRIPCION'), (94, 'N° DCTO'), (116, 'CHEQUES Y OTROS'), (139, 'DEPOSITOS Y OTROS'), (158, 'SALDO')),
    at((-105, 'CARGOS'), (-128, 'ABONOS')),
    at((-0, '03/08'), (-10, 'O.Gerencia'), (-26, '0123456789 Transf a Fintual Adm ge'), (116, '150.000')),
    at((-0, '10/08'), (-10, 'Agustinas'), (-26, '0123456789 Transf a TARJETA DE CREDITO VISA'), (116, '45.000'), (174, '5.000')),
    at((-0, '12/08'), (-10, 'Agustinas'), (-26, '0123456789 Transf. Juan Rojas Uno'), (93, '1234567'), (152, '30.000'), (168, '35.000')),
    at((-0, '31/08'), (-10, 'Agustinas'), (-26, 'COM.MANTENCION PLAN'), (116, '2.500')),
    at((-26, 'Resumen de Comisiones')),
    at((-26, '*********************')),
    at((-0, '31/08'), (-10, 'Agustinas'), (-26, 'COM.MANTENCION PLAN'), (116, '2.500')),
    '    INFORMACION DE CUENTA CORRIENTE',
    at((-5, 'SALDO INICIAL'), (-30, 'DEPOSITOS'), (-51, 'OTROS ABONOS'), (-78, 'CHEQUES'), (-100, 'OTROS CARGOS'), (-126, 'IMPUESTOS'), (-149, 'SALDO FINAL')),
    at((16, '200.000'), (37, '0'), (62, '30.000'), (83, '0'), (110, '197.500'), (132, '0'), (158, '32.500')),
    '    INFORMACION DE LA LINEA DE CREDITO',
])

SANTANDER_FOREIGN = '\n'.join([
    at((-8, 'SU EJECUTIVO DE CUENTA ES EJECUTIVO SANTANDER RUT BANCO')),
    at((-99, 'CUENTA CORRIENTE MX')),
    at((-6, 'ANA SOTO PRUEBA'), (-98, '0-051-00-99887-7'), (-117, '012 12345678')),
    at((-90, 'CARTOLA'), (-111, 'DESDE'), (-130, 'HASTA'), (-148, 'PAGINA')),
    at((-94, '11'), (-109, '01/11/2026'), (-128, '30/11/2026'), (-149, '1 DE  1')),
    at((-25, 'DETALLE DE MOVIMIENTOS'), (-114, 'SALDOS DIARIOS')),
    at((-1, 'FECHA'), (-12, 'SUCURSAL'), (-47, 'DESCRIPCION'), (92, 'N° DCTO'), (114, 'CHEQUES Y OTROS'), (137, 'DEPOSITOS Y OTROS'), (155, 'SALDO')),
    at((-104, 'CARGOS'), (-126, 'ABONOS')),
    at((-25, '** CARTOLA SIN MOVIMIENTOS **')),
    '    INFORMACION DE CUENTA CORRIENTE',
    at((-5, 'SALDO INICIAL'), (-29, 'DEPOSITOS'), (-50, 'OTROS ABONOS'), (-76, 'CHEQUES'), (-103, 'OTROS CARGOS'), (-129, 'IMPUESTOS'), (-151, 'SALDO FINAL')),
    at((15, '1.250,75'), (38, '0,00'), (61, '0,00'), (84, '0,00'), (107, '0,00'), (130, '0,00'), (154, '1.250,75')),
    '    INFORMACION DE LA LINEA DE CREDITO',
])

CHILE_ACCOUNT = '\n'.join([
    at((-60, 'Estado de Cuenta')),
    at((-60, 'CUENTA CORRIENTE')),
    at((-0, 'SR(A)(ES)'), (-90, 'LINEA DE CREDITO')),
    at((-0, 'Ana Soto Prueba'), (-90, 'APROBADO'), (-110, ':          500.000')),
    at((-0, 'EJECUTIVO DE CUENTA           :  Luis Rojas'), (-70, 'N° DE CUENTA       :  001002233344         MONEDA           :  PESOS')),
    at((-0, 'TELEFONO'), (-30, ':  0'), (-70, 'DESDE'), (-88, ':  30/10/2026           HASTA'), (-125, ':  30/11/2026')),
    at((-0, 'FECHA'), (-16, 'DETALLE DE TRANSACCION'), (-63, 'SUCURSAL'), (89, 'N° DOCTO'), (107, 'MONTO CHEQUES'), (131, 'MONTO DEPOSITOS'), (155, 'SALDO')),
    at((-0, 'DIA/MES'), (106, 'O CARGOS'), (130, 'O ABONOS')),
    at((-1, '30/10'), (-10, 'SALDO INICIAL'), (162, '10.500'), (-300, 'A')),
    at((-1, '05/11'), (-10, 'PRIMA SEGURO PROTECCION *'), (-60, 'CENTRAL'), (114, '500'), (162, '10.000'), (-300, 'A')),
    at((-1, '25/11'), (-10, 'CARGO POR PAGO TC'), (-60, 'INTERNET'), (115, '30.000'), (-300, 'A')),
    at((-1, '25/11'), (-10, 'TRASPASO DE:ANA SOTO PRUEBA'), (-60, 'INTERNET'), (137, '40.000'), (-300, 'A')),
    at((-1, '30/11'), (-10, 'SALDO FINAL'), (162, '20.000'), (-300, 'A')),
    at((-11, 'RETENCION A 1 DIA'), (-71, 'RETENCION A MAS DE 1 DIA'), (-121, 'SALDO DISPONIBLE A LA FECHA')),
])

CHILE_LINE = '\n'.join([
    at((-0, '12345678901234567890'), (-60, 'Estado de Cuenta')),
    at((-0, 'SR(A)(ES)'), (-60, 'LINEA DE CREDITO')),
    at((-0, 'Ana Soto Prueba'), (-90, 'VENCIMIENTO'), (-110, ':'), (-130, 'INDEFINIDO')),
    at((-90, 'MONTO APROBADO   :'), (-130, '500.000')),
    at((-90, 'MONTO UTILIZADO     :'), (-130, '20.000')),
    at((-0, 'EJECUTIVO DE CUENTA :           Luis Rojas'), (-70, 'N° DE CUENTA  :      001002235566'), (-130, 'MONEDA          : PESOS')),
    at((-0, 'TELEFONO'), (-30, ':0'), (-70, 'DESDE'), (-88, ':30/10/2026'), (-115, 'HASTA'), (-130, ':30/11/2026')),
    at((-0, 'FECHA'), (-16, 'DETALLE DE TRANSACCION'), (-63, 'SUCURSAL'), (89, 'N° DOCTO'), (107, 'MONTO CHEQUES'), (131, 'MONTO DEPOSITOS'), (155, 'SALDO')),
    at((-1, '30/10'), (-12, 'SALDO INICIAL'), (162, '480.000'), (-300, 'A')),
    at((-1, '30/11'), (-12, 'SALDO FINAL'), (162, '480.000'), (-300, 'A')),
])

BICE_ACCOUNT = '\n'.join([
    at((-0, '01/11'), (-16, 'Saldo Inicial'), (116, '100.000,00')),
    at((-0, '02/11'), (-16, 'Cargos Seguro por Linea Cred. Cta.'), (79, '1.500,00'), (116, '98.500,00')),
    at((-16, 'Credito Linea Cred. Pact.')),
    at((-0, '05/11 12345678'), (-16, 'Abono por transferencia de JUAN ROJAS'), (97, '200.000,00')),
    at((-16, 'DIAZ Rut 11.111.111-1 desde Santander')),
    at((-16, 'el 05/11/2026 a las 10:15')),
    at((-0, '05/11 12345679'), (-16, 'Transferencia de Ana Soto Prueba Rut'), (79, '98.000,00'), (116, '200.500,00')),
    at((-16, '12.345.678-5 desde Banco BICE a Comercio Rut')),
    '=== page 2',
    at((-0, '27/11 12345680'), (-16, 'Cargo por abono/pago de tarjeta de crédito'), (79, '150.500,00'), (116, '50.000,00')),
    at((-16, 'terminada en 0000, a través del canal')),
    at((-0, '28/11 12345681'), (-16, 'Toma de Fondos Mutuos Reg. Nro.12345678 por'), (79, '10.000,00')),
    at((-16, 'Internet el 28-11-2026 a las 10:00 hrs,')),
    at((-0, '28/11 12345682'), (-16, 'Transferencia de Ana Soto Prueba Rut'), (79, '5.000,00'), (116, '35.000,00')),
    at((-16, '12.345.678-5 desde Banco BICE a Fintual Rut')),
    at((-16, '76.000.000-0 a Cuenta Vista de Fintual, el')),
])

PREX_ACCOUNT = '\n'.join([
    at((-40, 'CARTOLA MENSUAL DE MOVIMIENTOS')),
    at((-0, ' Emisión'), (-20, '01/12/2026'), (-60, 'N° de Cartola'), (-90, '20')),
    at((-0, ' N° Cuenta Prex'), (-20, '12349876'), (-60, 'Desde      01/11/2026'), (-100, 'Hasta     30/11/2026')),
    'Moneda: Pesos chilenos          Saldo inicial: 90',
    at((-3, 'Fecha'), (-30, 'Descripción'), (-70, 'Tipo de          Entradas         Salidas')),
    at((-3, '05/11/2026'), (-30, 'Carga de saldo'), (-70, 'Abono'), (95, '5.000')),
    at((-3, '08/11/2026'), (-30, 'TIENDA DOS'), (-70, 'Compra'), (111, '1.090')),
    at((-3, 'Total Entradas'), (-60, '5.000')),
    at((-3, 'Total Salidas'), (-60, '1.090')),
    at((-3, 'Saldo Disponible (*)'), (-60, '4.000')),
])

TENPO_ACCOUNT = '\n'.join([
    at((-40, 'CARTOLA MENSUAL DE MOVIMIENTOS')),
    at((-0, 'Emisión'), (-20, '01/12/2026'), (-60, 'Cartola'), (-90, '11')),
    at((-0, 'Tarjeta Mastercard'), (-20, '512345XXXXXX4321'), (-60, 'Desde'), (-90, '01/11/2026')),
    at((-0, 'Moneda'), (-20, 'Pesos chilenos'), (-60, 'Hasta'), (-90, '30/11/2026')),
    at((-1, 'Fecha'), (-20, 'Descripción'), (-60, 'Tipo'), (90, 'Cargos'), (110, 'Abonos')),
    at((-1, '05/11/2026'), (-20, 'Transferencia recibida'), (-60, 'Abono'), (110, '$ 9.000')),
    at((-1, '09/11/2026'), (-20, 'KIOSCO TRES'), (-60, 'Compra'), (90, '$ 2.500')),
    at((-40, 'Total cargos'), (-65, 'Total abonos'), (-90, 'Saldo disponible (*)')),
    at((-40, '$ 2.500'), (-65, '$ 9.000'), (-90, '$ 7.100')),
])

# Until March 2026 Tenpo put a tab between words, and a daily gain for the money kept there.
TENPO_ACCOUNT_OLD = '\n'.join([
    at((-40, 'CARTOLA\tMENSUAL\tDE\tMOVIMIENTOS')),
    at((-0, 'Emisión'), (-43, '01/12/2026'), (-113, 'Cartola'), (-132, '9')),
    at((-0, 'Tarjeta\tMastercard'), (-43, '512345XXXXXX4321'), (-113, 'Desde'), (-132, '01/11/2026')),
    at((-0, 'Moneda'), (-43, 'Pesos\tchilenos'), (-113, 'Hasta'), (-132, '30/11/2026')),
    at((-0, 'Fecha'), (-15, 'Descripción'), (-87, 'Tipo'), (120, 'Cargos'), (138, 'Abonos')),
    at((-0, '02/11'), (-15, 'Transferencia\tde\tLuis\tPrueba'), (-87, 'Carga\tde\tsaldo'), (138, '$\t50.000')),
    at((-0, '03/11'), (-15, 'Ganancia\tdiaria\tal\t02/11/2026'), (-87, 'Carga\tde\tsaldo'), (138, '$\t5')),
    at((-0, '04/11'), (-15, 'Transferencia\ta\tAna\tSoto'), (-87, 'Inversión'), (122, '$\t10.000')),
    at((-0, '05/11'), (-15, 'Pago\ttarjeta\tde\tcrédito'), (-87, 'Inversión'), (122, '$\t20.000')),
    '=== page 2',
    at((-15, 'Total\tcargos'), (-57, 'Total\tabonos'), (-103, 'Saldo\tdisponible\t(*)')),
    at((-18, '$\t30.000'), (-65, '$\t50.005'), (-112, '$\t21.005')),
])

FALABELLA_ACCOUNT = '\n'.join([
    at((-137, 'SR (A)')),
    at((-136, 'Numero de Cuenta                           :  01-234-567890-1')),
    at((-136, 'Oficina                                               :  001SUCURSAL UNO')),
    at((-136, 'Fecha  desde                                   :  01/11/2026   Hasta : 30/11/2026')),
    'RESUMEN DEL PERIODO',
    'Resumen de Saldos',
    at((-21, 'Saldo Inicial'), (-82, 'Saldo Final'), (-141, 'Retenciones'), (-185, 'Saldo Disponible')),
    at((-27, '$9.500'), (-102, '$12.000'), (-178, '$0'), (-250, '$12.000')),
    at((-24, 'Depósitos'), (-81, 'Otros Abonos'), (-142, 'Cheques')),
    at((-31, '$0'), (-107, '$5.000'), (-183, '$0')),
    'MOVIMIENTOS',
    at((-4, 'Fecha'), (-26, 'Oficina'), (-48, 'N° Documento'), (-86, 'Descripción'), (-132, 'Cargo'), (-161, 'Abono'), (-191, 'Saldo')),
    at((-2, '03/11/2026'), (-17, 'SUCURSAL CENTRO'), (-79, '0'), (-85, 'COMPRA. KIOSCO CUATRO'), (163, '$2.500'), (207, '$0'), (252, '$7.000')),
    at((-2, '20/11/2026'), (-17, 'SUCURSAL CENTRO'), (-79, '7'), (-85, 'TRANSFERENCIA DE LUIS PRUEBA'), (163, '$0'), (207, '$5.000'), (252, '$12.000')),
    'Entenderemos   aprobado   este   estado   de   cuenta',
])

COPEC_ACCOUNT = '\n'.join([
    at((-40, 'CARTOLA MENSUAL DE MOVIMIENTOS')),
    at((-5, 'Correo'), (-30, 'ana@example.cl'), (-70, 'Periodo Cartola         Desde      01-11-2026')),
    at((-5, 'Número de Cuenta'), (-30, 'XXXXXXX7788'), (-94, 'Hasta      30-11-2026')),
    at((-1, 'Detalle de movimientos'), (-120, 'Saldo Inicial')),
    at((-122, '$1.000')),
    at((-4, 'Fecha'), (-25, 'Descripción'), (90, 'Cargos'), (110, 'Abonos'), (130, 'Saldo')),
    at((-4, '03-11-2026'), (-25, 'Carga'), (110, '$20.000'), (130, '$21.000')),
    at((-4, '04-11-2026'), (-25, 'Combustible'), (90, '$15.000'), (130, '$6.000')),
    at((-84, 'Total Cargos'), (-104, 'Total Abonos'), (-124, 'Saldo Final')),
    at((-84, '$15.000'), (-104, '$20.000'), (-124, '$6.000')),
])

SANTANDER_CARD = '\n'.join([
    at((-60, 'ESTADO DE CUENTA EN MONEDA NACIONAL DE TARJETA DE CRÉDITO')),
    at((-0, 'Nº DE TARJETA DE CRÉDITO'), (-50, 'XXXX XXXX XXXX 0000'), (-90, 'WORLDMEMBER VISA')),
    'FECHA ESTADO DE CUENTA',
    at((-40, 'CUPO TOTAL         CUPO UTILIZADO         CUPO DISPONIBLE'), (-120, 'CAE PREPAGO')),
    at((-0, 'CUPO TOTAL'), (-40, '$ 1.000.000'), (-60, '$ 200.000'), (-85, '$ 800.000')),
    at((-0, 'CUPO TOTAL AVANCE EN EFECTIVO'), (-40, '$ 0'), (-60, '$ 0'), (-85, '$ 0'), (-120, '2,99 %')),
    at((-1, 'CAE se calcula sobre un supuesto'), (-80, 'PERÍODO FACTURADO          21/11/2026  20/12/2026')),
    at((-80, 'PAGAR HASTA'), (-110, '05/01/2027')),
    at((-0, '1.PERÍODO ANTERIOR'), (-60, 'DESDE'), (-80, 'HASTA')),
    at((-0, 'PERÍODO DE FACTURACIÓN ANTERIOR'), (-60, '21/10/2026'), (-80, '20/11/2026')),
    at((-0, 'MONTO FACTURADO A PAGAR (PERÍODO ANTERIOR)'), (-80, '$ 90.000')),
    at((-0, 'MONTO PAGADO PERÍODO ANTERIOR'), (-80, '$ -90.000')),
    ' 2.PERÍODO ACTUAL',
    at((-50, '1. TOTAL OPERACIONES'), (-120, '$ 110.000')),
    at((-50, 'MOVIMIENTOS TARJETA XXXX-0000'), (-120, '$ 110.000')),
    at((-0, 'Santiago'), (-18, '22/11/2026 Com Mantencion Tarjeta'), (-120, '$900')),
    at((-18, '01/12/2026 MONTO CANCELADO'), (-120, '$ -90.000')),
    at((-0, 'LAS CONDES'), (-18, '02/12/2026 MERPAGO*TIENDAUNO'), (-120, '$45.990')),
    at((-0, 'SANTIAGO'), (-18, '03/12/2026 MUEBLERIA NORTE'), (-80, '$120.000'), (-95, '$120.000'), (-105, '01/03'), (-120, '$40.000')),
    '=== page 2',
    at((-0, 'SANTIAGO'), (-18, '04/12/2026 SUCURSAL 12 CENTRO'), (-120, '$33.110')),
    at((-50, '3. CARGOS, COMISIONES, IMPUESTOS Y ABONOS'), (-120, '$ -10.000')),
    at((-0, 'LAS CONDES'), (-18, '05/12/2026 NOTA DE CREDITO'), (-120, '$-10.000')),
    at((-50, '4. INFORMACION COMPRAS EN CUOTAS EN EL PERIODO'), (-120, '$ 0')),
    ' III.     INFORMACIÓN DE PAGO',
    at((-0, 'MONTO TOTAL FACTURADO A PAGAR'), (-60, '$ 110.000         EVOLUCION MONTOS FACTURADOS Y PAGADOS')),
    at((-0, 'PRÓXIMO PERÍODO DE FACTURACIÓN'), (-60, '21/12/2026    20/01/2027')),
])

# From October 2026. On some pages the date touches the description, and a payment slip sits between the two pages of movements.
SANTANDER_CARD_NEW = '\n'.join([
    at((-43, 'ESTADO DE CUENTA EN MONEDA NACIONAL DE TARJETA DE CRÉDITO')),
    at((-0, 'Nº DE TARJETA DE CRÉDITO'), (-35, 'XXXX XXXX XXXX 0000'), (-75, 'WORLDMEMBER VISA')),
    at((-45, 'CUPO TOTAL'), (-64, 'CUPO UTILIZADO'), (-86, 'CUPO DISPONIBLE')),
    at((-0, 'CUPO TOTAL'), (-48, '$ 1.000.000'), (-68, '$ 200.000'), (-90, '$ 800.000')),
    at((-1, 'CAE se calcula sobre un supuesto'), (-103, 'PERÍODO FACTURADO'), (-130, '25/09/2026  26/10/2026')),
    at((-103, 'PAGAR HASTA'), (-136, '10/11/2026')),
    at((-0, '1.PERÍODO ANTERIOR'), (-64, 'DESDE'), (-86, 'HASTA')),
    at((-1, 'PERÍODO DE FACTURACIÓN ANTERIOR'), (-63, '25/08/2026'), (-85, '24/09/2026')),
    at((-1, 'SALDO ADEUDADO INICIO PERÍODO ANTERIOR'), (-67, '$ -150.000')),
    at((-0, 'MONTO FACTURADO A PAGAR (PERÍODO ANTERIOR)'), (-68, '$ 90.000')),
    at((-0, 'MONTO PAGADO PERÍODO ANTERIOR'), (-67, '$ -240.000')),
    at((-1, 'SALDO ADEUDADO FINAL PERÍODO ANTERIOR'), (-67, '$ -150.000')),
    ' 2.PERÍODO ACTUAL',
    at((-31, '1. TOTAL OPERACIONES'), (-143, '$ 386.990')),
    at((-31, 'MOVIMIENTOS TARJETA XXXX-0000'), (-143, '$ 386.990')),
    at((-0, 'SANTIAGO'), (-20, '28/09/2026MUEBLERIA NORTE 24'), (-144, '$201.990')),
    at((-20, '01/10/2026MONTO CANCELADO'), (-105, '$ -50.000')),
    at((-0, 'LAS CONDES'), (-20, '02/10/2026MERPAGO*TIENDAUNO'), (-145, '$45.000')),
    at((-24, 'COMPROBANTE DE PAGO'), (-103, 'COMPROBANTE DE PAGO')),
    at((-1, 'PAGAR HASTA'), (-34, 'MONTO TOTAL FACTURADO A PAGAR'), (-79, 'PAGAR HASTA'), (-114, 'MONTO TOTAL FACTURADO A PAGAR')),
    at((-1, '10/11/2026'), (-34, '$ 186.990'), (-79, '10/11/2026'), (-114, '$ 186.990')),
    '=== page 2',
    ' 2.PERÍODO ACTUAL',
    at((-0, 'Santiago'), (-19, '05/10/2026Com Mantencion Tarjeta'), (-146, '$5.000')),
    at((-0, 'LAS CONDES'), (-19, '06/10/2026 MUSICA EN LINEA'), (-64, 'COMPRAS P.A.T.'), (-146, '$35.000')),
    at((-0, 'LAS CONDES'), (-19, '07/10/2026 PAYU  *COMIDA 12 DEL SUR'), (-145, '$100.000')),
    at((-30, '2. PRODUCTOS O SERVICIOS VOLUNTARIAMENTE CONTRATADOS'), (-143, '$ 0')),
    at((-30, '3. CARGOS, COMISIONES, IMPUESTOS Y ABONOS'), (-143, '$ 0')),
    at((-30, '4. INFORMACION COMPRAS EN CUOTAS EN EL PERIODO'), (-143, '$ 0')),
    ' III.     INFORMACIÓN DE PAGO',
    at((-1, 'MONTO TOTAL FACTURADO A PAGAR'), (-67, '$ 186.990'), (-88, 'EVOLUCION MONTOS FACTURADOS Y PAGADOS')),
])

CHILE_CARD = '\n'.join([
    at((-60, 'ESTADO DE CUENTA NACIONAL DE TARJETA DE CRÉDITO')),
    at((-1, 'N° DE TARJETA DE CRÉDITO'), (-50, 'XXXX XXX1  2345  0000')),
    at((-1, 'FECHA ESTADO DE CUENTA'), (-50, '23/12/2026')),
    at((-40, 'CUPO TOTAL'), (-60, 'CUPO UTILIZADO'), (-80, 'CUPO DISPONIBLE'), (-110, 'CAE PREPAGO')),
    at((-2, 'CUPO TOTAL'), (-40, '$'), (60, '2.000.000   $'), (80, '0  $'), (105, '2.000.000')),
    at((-2, 'CAE se calcula'), (-80, 'PERÍODO FACTURADO'), (-110, '24/11/2026    23/12/2026')),
    at((-80, 'PAGAR HASTA'), (-110, '08/01/2027')),
    at((-2, 'PERÍODO DE FACTURACIÓN ANTERIOR'), (-60, '24/10/2026'), (-80, '23/11/2026')),
    at((-2, 'MONTO FACTURADO A PAGAR (PERÍODO ANTERIOR)'), (-70, 'A     $'), (100, '11.900')),
    '  2.  PERÍODO ACTUAL',
    at((-50, '1.TOTAL OPERACIONES')),
    at((-17, '25/11/26    123456789012     MONTO CANCELADO'), (-80, '$'), (100, '-11.900 $'), (118, '-11.900 01/01'), (-125, '$'), (140, '-11.900')),
    at((-30, 'TOTAL PAGOS A LA CUENTA'), (-100, 'B   $'), (140, '-11.900')),
    '   III. INFORMACIÓN DE PAGO',
    at((-2, 'MONTO TOTAL FACTURADO A PAGAR ('), (-40, 'A+B+C+D+E+F          +G  )  $'), (90, '0')),
    '=== page 3',
    at((-60, 'ESTADO DE CUENTA INTERNACIONAL DE TARJETA DE CREDITO')),
    at((-2, 'CUPO TOTAL'), (-40, 'US$'), (60, '1.000,00   US$'), (80, '-10,00   US$'), (105, '1.000,00')),
    at((-2, 'SALDO ANTERIOR FACTURADO'), (-40, 'US$'), (60, '20,00'), (-80, 'PERIODO FACTURADO DESDE'), (-120, '24/11/2026')),
    at((-2, 'ABONO REALIZADO'), (-40, 'US$'), (60, '-20,00'), (-80, 'PERIODO FACTURADO HASTA'), (-120, '23/12/2026')),
    at((-2, 'DEUDA TOTAL'), (-40, 'US$'), (60, '1.262,50'), (-80, 'PAGAR HASTA'), (-120, '08/01/2027')),
    at((-2, 'NÚMERO REFERENCIA'), (-30, 'FECHA'), (-45, 'DESCRIPCIÓN OPERACIÓN O COBRO'), (-90, 'CIUDAD'), (-105, 'PAIS'), (-115, 'MONTO'), (-130, 'MONTO US$')),
    at((-40, 'TOTAL DE PAGOS'), (-105, 'US$'), (135, '-20,00')),
    at((-2, '123456789012'), (-30, '30/11/2026'), (-45, 'PAGO DOLARES'), (-90, 'SANTIAGO'), (-105, 'CL'), (122, '-20,00'), (137, '-20,00')),
    at((-40, 'TOTAL DE COMPRAS'), (-105, 'US$'), (135, '1.262,50')),
    at((-2, '123456789013'), (-30, '01/12/2026'), (-45, 'TIENDA EXTERIOR'), (-90, 'NEW YORK'), (-105, 'US'), (122, '12,50'), (137, '12,50')),
    at((-2, '123456789014'), (-30, '02/12/2026'), (-45, 'HOTEL LEJANO'), (-90, 'PARIS'), (-105, 'FR'), (122, '1.100,00'), (137, '1.250,00')),
    at((-40, 'COMISIONES, OTROS CARGOS Y ABONOS A LA CUENTA'), (-105, 'US$'), (135, '0,00')),
    at((-2, 'Pagar Hasta'), (-40, 'Monto Facturado')),
    at((-2, '08/01/2027'), (-40, 'US$'), (60, '1.262,50')),
])
PAYSLIP = '\n'.join([
    at((-0, 'Liquidación de Sueldo')),
    at((-0, 'Empleador: Empresa Inventada SpA (76.123.456-0)'), (-90, 'Mes: Noviembre 2026')),
    at((-0, 'Sr(a): Soto, Ana'), (-90, 'RUT: 12.345.678-5')),
    at((-0, 'Inicio Contrato: 10 septiembre 2024'), (-90, 'Sueldo Base: $ 2.000.000')),
    at((-0, 'HABERES IMPONIBLES'), (70, '$ 2.500.000'), (-90, 'DESCUENTOS LEGALES'), (150, '$ 500.000')),
    at((-0, 'Sueldo Base'), (70, '$ 2.000.000'), (-90, 'Cotiz. Previ. Obligatoria'), (150, '$ 300.000')),
    at((-0, 'Gratificación'), (70, '$ 200.000'), (-90, 'Impuesto Único'), (150, '$ 200.000')),
    at((-0, 'Wellbeing Gimnasio'), (70, '$ 300.000'), (-90, 'OTROS DESCUENTOS'), (150, '$ 250.000')),
    at((-0, 'HABERES NO IMPONIBLES'), (70, '$ 50.000'), (-90, 'Espp B'), (150, '$ 250.000')),
    at((-0, 'TOTAL HABERES'), (70, '$ 2.550.000'), (-90, 'TOTAL DESCUENTOS'), (150, '$ 750.000')),
    at((-0, 'LÍQUIDO A RECIBIR:'), (70, '$ 1.800.000')),
])

# The same employer's older design: every total in one row, under its names.
PAYSLIP_OLD = '\n'.join([
    'EMPRESA INVENTADA SPA',
    at((-0, 'Av. Inventada 100, Santiago')),
    at((-0, 'RUT: 76.123.456-0')),
    at((-30, 'Liquidación de remuneraciones')),
    at((-30, 'Sueldo Octubre 2025')),
    at((-0, 'Soto, Ana'), (-70, 'Código de Empleado 12.345.678-5')),
    at((-0, 'Fecha de contratación 01/09/2025'), (-70, 'Sueldo Base $ 900.000')),
    at((-0, 'HABERES'), (-70, 'DESCUENTOS')),
    at((-0, 'Sueldo Base'), (40, '30,00'), (60, '900.000'), (-70, 'Cotización Previsional'), (130, '110.000')),
    at((-0, 'Gratificación'), (60, '200.000'), (-70, 'Fonasa'), (130, '70.000')),
    at((-0, 'TOTAL'), (60, '1.100.000'), (-70, 'TOTAL'), (130, '180.000')),
    at((-0, 'Total haberes'), (-40, 'Descuentos legales'), (-75, 'Descuentos varios'), (-110, 'Líquido a pagar')),
    at((20, '$ 1.100.000'), (60, '$ 180.000'), (130, '$ 920.000')),
    'Son: NOVECIENTOS VEINTE MIL',
    'por lo cual no tengo reclamo alguno en contra de EMPRESA INVENTADA SPA',
    at((-0, 'Nombre :Soto, Ana'), (-60, 'Fecha de Ingreso :01 de septiembre de 2025')),
])

CMR_CARD = '\n'.join([
    at((-0, 'N° de Contrato:'), (-40, '512345******0000')),
    at((-60, '· Pagar hasta'), (-100, '10/11/2026')),
    at((-60, '· Monto total facturado a pagar'), (-110, '15.000')),
    at((-52, 'Cupo Total    Cupo Utilizado  Cupo Disponible')),
    at((-0, 'Cupo Total*'), (60, '3.000.000'), (84, '15.000'), (105, '2.985.000')),
    at((-0, 'Cupo Compras'), (60, '3.000.000'), (84, '15.000'), (105, '2.985.000')),
    at((-0, 'Tasa Interés Vigente'), (-40, '2,99%'), (-80, 'Período Facturado'), (-110, '25/09/2026'), (-130, '24/10/2026')),
    'II. DETALLE',
    at((-0, 'Período de Facturación anterior'), (-60, '25/08/2026'), (-80, '24/09/2026')),
    at((-0, 'Monto facturado o a pagar período anterior'), (-90, '100.000')),
    at((-0, '2.1 Total Operaciones')),
    'COMPRAS NACIONALES',
    at((-2, 'S/I'), (-36, '02/10/2026     FERRETERIA SUR'), (-121, 'T'), (150, '15.000'), (175, '15.000'), (187, '01/01'), (200, '15.000')),
    ' 2.3 Cargos, Comisiones, Impuestos y Abonos',
    at((-2, 'S/I'), (-36, '05/10/2026     Pago Tarjeta Cmr'), (-121, 'T'), (150, '-100.000'), (187, '01/01')),
    '  III. INFORMACIÓN DE PAGO',
    at((-1, 'Monto Total Facturado a Pagar'), (-60, '15.000')),
])

TENPO_CARD = '\n'.join([
    at((-60, 'ESTADO DE CUENTA DE TARJETA DE CRÉDITO')),
    at((-0, 'Nombre del Titular'), (-54, 'N° Tarjeta de Crédito Digital'), (-107, 'N° Tarjeta de Crédito Física'), (-161, 'Fecha Estado de Cuenta')),
    at((-0, 'ANA SOTO PRUEBA'), (-54, '5123xxxxxxxx1111'), (-107, '5123xxxxxxxx2222'), (-161, '20/12/2026')),
    at((-2, 'Cupo'), (-28, 'Cupo Total'), (-64, 'Cupo Utilizado'), (-109, 'Cupo Disponible')),
    at((-3, 'Cupo Total'), (-27, '$1.500.000'), (-63, '$112.500'), (-109, '$1.387.500')),
    at((-10, 'Periodo Facturado'), (-60, '21/11/2026           20/12/2026')),
    at((-10, 'Pagar Hasta'), (-60, '05/01/2027')),
    'II. Detalle',
    at((-0, 'Periodo de Facturación Anterior'), (-60, '21/10/2026'), (-80, '20/11/2026')),
    at((-0, 'Monto Facturado (o a pagar) Período Anterior (A)'), (-80, '$0'), (-110, 'text')),
    ' 2. Periodo Actual',
    at((-0, '1. Total Operaciones'), (-100, '(B) $112.500')),
    at((-0, 'text'), (-17, '18/12/2026        COPEC CENTRO SANTIAGO'), (94, 'Digital'), (117, '$112.500'), (151, '$112.500'), (174, '01/01'), (202, '$112.500')),
    at((-35, 'CL')),
    at((-0, 'Total de compras Nacionales'), (-100, '$112.500')),
    '  III. Información de Pago',
    at((-2, 'Monto Total Facturado (o a Pagar) (A+B+C+D)'), (-80, '$112.500')),
])

BICE_CARD = '\n'.join([
    at((-38, 'Estado de Cuenta Nacional de Tarjeta de Crédito')),
    at((-0, 'Nombre del Titular'), (-51, 'ANA SOTO PRUEBA')),
    at((-0, 'Nº de Tarjeta de Crédito'), (-51, 'XXXXXX-XXXXXX-0000')),
    at((-0, 'Fecha Estado de Cuenta'), (-51, '20/11/2026')),
    at((-25, 'Cupo Total'), (-45, 'Cupo Utilizado'), (-66, 'Cupo Disponible')),
    at((-0, 'Cupo total'), (-25, '$ 5,000,000'), (-45, '$ 250,000'), (-66, '$ 4,750,000')),
    at((-0, 'Cupo Total Avance'), (-25, '$ 1,000,000'), (-45, '$ 0'), (-66, '$ 1,000,000')),
    at((-77, 'Período Facturado'), (-104, '22/10/2026'), (-128, '20/11/2026')),
    at((-80, 'Pagar Hasta'), (-117, '05/12/2026')),
    at((-0, '1. PERÍODO ANTERIOR'), (-55, 'Desde'), (-77, 'Hasta')),
    at((-0, 'Monto Facturado a Pagar (Período Anterior)'), (-68, '$ 100,500')),
    at((-0, 'Saldo Adeudado Final Período Anterior'), (-76, '$ 0')),
    at((-85, 'Recuerde que puede pagar este estado de cuenta en BICE')),
    at((-20, 'COMPROBANTE DE PAGO'), (-90, 'COMPROBANTE DE PAGO')),
    at((-5, 'Pagar Hasta'), (-36, 'Monto Facturado a Pagar')),
    at((-5, '05/12/2026'), (-36, '$ 152,489')),
    '=== page 2',
    '2. PERÍODO ACTUAL',
    at((-0, 'Operación'), (-14, 'Operación'), (-28, 'Referencia')),
    at((-0, '1.TOTAL OPERACIONES'), (-133, '46,999')),
    at((-14, '05/11/26'), (-28, '12345'), (-47, 'MONTO CANCELADO'), (-91, '-100,500'), (-105, '-100,500'), (-119, '01/01'), (-132, '-100,500')),
    at((-0, 'SANTIAGO'), (-14, '23/10/26'), (-28, '123456789012'), (-47, 'PAYU *COMIDA DEL SUR SANTIAGO'), (-94, '7,500'), (-109, '7,500'), (-119, '01/01'), (-133, '7,500')),
    at((-0, 'LAS'), (-14, '30/10/26'), (-28, '123456789013'), (-47, 'TIENDA DEL CERRO LAS CONDES'), (-93, '39,999'), (-107, '39,999'), (-119, '01/01'), (-132, '39,999')),
    'CONDES',
    at((-0, 'SANTIAGO'), (-14, '02/11/26'), (-28, '12345678901'), (-47, 'D. LIBROS LA PLAZA 1234SANTIAGO'), (-92, '300,000'), (-106, '300,000'), (-119, '01/03'), (-131, '100,000')),
    at((-0, '2.PRODUCTOS O SERVICIOS VOLUNTARIAMENTE CONTRATADOS'), (-71, 'SIN MOVIMIENTOS'), (-139, '0')),
    at((-0, '3.CARGOS, COMISIONES, IMPUESTOS Y ABONOS'), (-134, '4,990')),
    at((-14, '20/11/26'), (-28, '123456789'), (-47, 'COMISION ADMINISTRACION MENSUAL'), (-94, '4,990'), (-109, '4,990'), (-119, '01/01'), (-133, '4,990')),
    at((-47, 'SEGURO DEBITO CARGOS DE')),
    '=== page 3',
    ' III.    INFORMACIÓN DE PAGO',
    at((-0, 'Monto Total Facturado a Pagar'), (-51, '$ 152,489')),
])

BICE_FUNDS = '\n'.join([
    at((-60, 'BICE'), (-80, 'INVERSIONES')),
    at((-60, 'Nombre:'), (-90, 'Ana Soto Prueba')),
    at((-60, 'Fecha del Informe:'), (-90, 'Período desde el 01/11/2026 al 30/11/2026')),
    at((-60, 'Moneda del Informe:'), (-90, 'CLP')),
    at((-60, 'Tipo de Cambio Cierre:'), (-90, '1.234,5 (CLP/USD)')),
    'BICE INVERSIONES',
    '=== page 2',
    at((-0, 'Resumen de tus inversiones'), (-120, 'BICE        INVERSIONES')),
    '       30 de noviembre de 2026',
    at((-0, 'Patrimonio'), (-20, 'Patrimonio al cierre octubre'), (-52, 'Abonos de noviembre'), (-80, 'Retiros de noviembre'), (-108, 'Rentado en noviembre'), (-140, 'Activos Consolidados')),
    at((-0, '$5.390.000'), (-20, '$4.400.000'), (-52, '$1.000.000'), (-80, '$0'), (-108, '$-10.000'), (-140, 'Inversiones Consolidadas'), (-170, '$ 0')),
    at((-140, 'Inversiones No Consolidadas'), (-170, '$ 5.390.000')),
    '=== page 5',
    at((-4, 'BICE DIGITAL BALANCEADO DIGITAL'), (-50, '1'), (-60, '3.400,1234'), (-80, '$ 1.500,0000'), (-100, '$ 1.584,1301'), (-120, '$ 5.390.000'), (-140, '1,23%'), (-155, '100,00%')),
])

BICE_FUNDS_OLD = '\n'.join([
    at((-0, 'Cliente:'), (-20, 'Ana Soto P.'), (-60, 'Rut:'), (-80, '12.345.678-5')),
    at((-0, 'Período:'), (-20, '01-06-2026 al 30-06-2026'), (-60, 'Fecha Emisión:'), (-90, '06-07-2026')),
    'Resumen de sus inversiones',
    at((-3, 'Fondos Mutuos'), (-40, '3.030.000'), (-60, '0,00'), (-80, '0')),
    at((-0, 'Patrimonio'), (-40, '3.030.000'), (-60, '900,50'), (-80, '0')),
    'DETALLE DE INVERSIONES EN $',
    at((-0, 'Resumen Cartera en $'), (-60, 'Resumen de Movimientos Caja en $')),
    at((-0, 'Valor inicial al 31-05-2026   (A)'), (-45, '2.000.000'), (-70, 'Monto $'), (-90, 'Saldo $')),
    at((-0, 'Abonos/Retiros    (B)'), (-45, '1.000.000     Inicial'), (-90, '0')),
    at((-0, 'Ganancia/Perdida(1)'), (-45, '30.000'), (-60, 'Compras/Aportes(C)'), (-90, '1.000.000')),
    at((-0, 'Valor Final al 30-06-2026(D)'), (-45, '3.030.000'), (-60, 'Ventas/Rescates      (D)'), (-90, '0')),
    'DETALLE DE INVERSIONES EN US$',
    at((-0, 'Valor inicial al 31-05-2026   (A)'), (-45, '900,50')),
])


def _fund(name, series, units, price, balance):
    return f' FM {name:<40}{series:^24}{units:>20}{price:>26}{balance:>30}'


_FUNDS = '                        Fondo                                      Serie                      Cuotas                Valor cuota (CLP)             Balance (CLP)'
FINTUAL_VALUE = '\n'.join([
    'CERTIFICADO DE INVERSIÓN',
    'Con fecha 31 de diciembre del 2026, Fondo Inventado Administradora S.A., RUT 76.000.000-0, certifica que el 30',
    'de diciembre del 2026 Ana Soto Prueba, RUT 12.345.678-5 mantiene los siguientes saldos de cuotas de fondos',
    'Inversiones', _FUNDS,
    _fund('Inventado Uno 500', 'A', '1.000,5000', '$1.200,0000', '$1.200.600'),
    _fund('Inventado Dos', 'A', '0,0000', '$0', '$0'),
    _fund('Inventado Tres 401', 'A', '50,0000', '$1.000,0000', '$50.000'),
    ' Total' + ' ' * 134 + '$1.250.600',
    'Ahorro Previsional Voluntario (APV)', _FUNDS,
    _fund('Inventado Uno 500', 'APV', '10,0000', '$1.000,0000', '$10.000'),
    ' Total' + ' ' * 139 + '$10.000',
    'Bonificación del Estado', _FUNDS,
    ' Total' + ' ' * 145 + '$0',
])


def _moved(day, name, put, taken, price, left, pesos_in, pesos_out, kind, balance):
    return f'{day}    {name:<22}Inventado Tres 401        A{put:>13}{taken:>12}{price:>13}{left:>13}{pesos_in:>14}{pesos_out:>14}{kind:>32}{balance:>14}'


FINTUAL_MOVES = '\n'.join([
    ' ' * 60 + 'CERTIFICADO DE TRANSACCIONES DE', ' ' * 60 + 'ANA SOTO PRUEBA', ' ' * 60 + '12.345.678-5', ' ' * 60 + '31 de diciembre del 2026',
    '   Fecha      Nombre Inversión            Nombre Fondo             Serie     Aporte       Rescate         Valor       Cuotas         Pesos        Pesos            Tipo de transacción               Pesos',
    _moved('28/12/2026', 'Viaje (57B)', '100,0000', '0', '1.000,0000', '900,0000', '$100.000', '0', 'Depósito', '$900.000'),
    _moved('15/11/2026', 'Viaje (57B)', '0', '50,0000', '1.000,0000', '800,0000', '0', '$50.000', 'Retiro', '$800.000'),
    _moved('02/10/2026', 'Casa', '10,0000', '0', '1.000,0000', '10,0000', '$10.000', '0', 'Movimiento desde otra inversión', '$10.000'),
    _moved('02/10/2026', 'Viaje (57B)', '0', '10,0000', '1.000,0000', '850,0000', '0', '$10.000', 'Movimiento a otra inversión', '$850.000'),
    '=== page 2',
    _moved('11/08/2024', 'Inversión anual', '860,0000', '0', '1.000,0000', '860,0000', '$860.000', '0', 'Depósito', '$860.000'),
])

# AFP UNO: every month, the value and the month's contribution. Every four months, all that moved.
UNO_MONTH = '\n'.join([
    '¡Hola, ANA SOTO PRUEBA!',
    'Te presentamos tu Estado de Cuenta Mensual',
    at((-0, 'A continuación te mostramos los saldos en tu'), (-52, 'Cuenta Obligatoria')),
    'y el estado de pago de tus cotizaciones.',
    at((-30, 'Total ahorrado al 30 de noviembre de 2026')),
    at((-32, 'Saldo Acumulado $1.300.000')),
    at((-30, 'Detalle de tus ahorros al 30 de noviembre de 2026')),
    at((-40, 'Cuenta Obligatoria')),
    at((-20, '$1.300.000'), (-50, 'A'), (-80, '26,00')),
    at((-20, 'Los saldos mostrados consideran el Valor Cuota al 30/11/2026:')),
    'Fondo A $50.000,00 - Fondo B $41.000,50 - Fondo C $40.000,00 - Fondo D $30.000,00 - Fondo E',
    at((-40, '$52.000,10.')),
    at((-8, 'Movimientos de tus cuentas durante noviembre 2026')),
    at((-60, 'Cuenta Obligatoria')),
    at((-6, '¿Cuánto aporté? *'), (-64, '$120.000')),
    at((-6, '¿Cuánto giré?'), (-64, '$0')),
    at((-6, 'Al 30 de noviembre de 2026, llevas 14 meses'), (-60, 'en UNO afp con tu cuenta')),
])
UNO_FOUR_MONTHS = '\n'.join([
    'ANA SOTO PRUEBA', at((-60, 'RESUMEN')), at((-50, '(CUATRIMESTRE MAYO - AGOSTO 2026)')), at((-50, 'MI AHORRO TOTAL EN A.F.P. UNO')),
    at((-10, 'Saldo Inicial al 30/04/2026'), (-80, 'Saldo Final al 31/08/2026')),
    at((-10, '$ 400.000'), (-80, '$ 900.000')),
    at((-1, '¿Cuánto ahorro tenía al 30/04/2026?'), (-90, '$ 400.000')),
    at((-1, '¿Cuánto aporté?'), (-90, '$ 480.000')),
    at((-1, '¿Cuánto pagué en comisiones a la A.F.P.?'), (-90, '$ -20.000')),
    at((-1, '¿Tuve otros ingresos? 1'), (-90, '$ 210.000')),
    at((-1, '¿Tuve otros egresos? 2'), (-90, '$ -200.000')),
    at((-1, '¿Cuál fue mi ganancia o pérdida del cuatrimestre?'), (-90, '$ 30.000')),
    at((-1, '¿Cuánto ahorro tengo al 31/08/2026?'), (-90, '$ 900.000')),
    at((-1, '¿En qué Fondos de Pensiones están mis ahorros? 3'), (-90, 'A')),
])
