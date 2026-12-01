# Spec Delta: caja-ventas

## MODIFIED Requirements

### Requirement: Un cobro registra una sola venta
El sistema MUST registrar como máximo una venta por carrito, aunque el cobro llegue varias veces (doble clic en "Confirmar cobro", reintento de red o recarga). Las peticiones repetidas reciben la misma venta ya registrada, sin descontar stock otra vez. La huella del cobro incluye productos, cantidades, método de pago, cliente, tipo de comprobante y usuario.

#### Scenario: Doble clic en Cobrar
- **DADO** (GIVEN) un carrito con productos
- **CUANDO** (WHEN) el vendedor hace doble clic en "Cobrar" en la barra inferior
- **ENTONCES** (THEN) se abre una sola hoja de cobro y no se registra ninguna venta hasta pulsar "Confirmar cobro"

#### Scenario: Doble clic en Confirmar cobro
- **DADO** (GIVEN) la hoja de cobro abierta con un carrito válido
- **CUANDO** (WHEN) el vendedor hace doble clic en "Confirmar cobro"
- **ENTONCES** (THEN) se registra una sola venta, el stock se descuenta una sola vez y el botón queda deshabilitado mientras se procesa

#### Scenario: Reintento tras respuesta perdida
- **DADO** (GIVEN) un cobro que el servidor registró pero cuya respuesta no llegó al navegador
- **CUANDO** (WHEN) el navegador reenvía el mismo cobro
- **ENTONCES** (THEN) el servidor responde con la venta ya registrada y no crea otra

#### Scenario: Dos peticiones simultáneas del mismo cobro
- **DADO** (GIVEN) un carrito con 2 unidades de "Gaseosa Inventada 500 ml", que tiene stock 10
- **CUANDO** (WHEN) llegan al servidor a la vez dos peticiones de cobro con el mismo identificador de carrito y el mismo contenido
- **ENTONCES** (THEN) se registra una sola venta y el stock queda en 8
- **Y** (AND) las dos peticiones reciben esa misma venta, sin mensaje de error

#### Scenario: Venta siguiente
- **DADO** (GIVEN) una venta recién registrada
- **CUANDO** (WHEN) el vendedor arma un carrito nuevo idéntico para otro cliente y cobra
- **ENTONCES** (THEN) se registra una segunda venta distinta

#### Scenario: Reutilización de la clave con otro contenido
- **DADO** (GIVEN) una venta registrada para un carrito
- **CUANDO** (WHEN) llega un cobro con el mismo identificador de carrito pero otros productos, cantidades, método de pago, cliente, tipo de comprobante o usuario
- **ENTONCES** (THEN) el servidor lo rechaza y no crea ni modifica ninguna venta
