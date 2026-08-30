# PizzaFlow Beta

Beta móvil para reemplazar el registro en papel de una pizzería. Incluye toma de pedidos, seguimiento individual de pizzas en cocina, cobro, cierre diario, menú editable y tokens de soporte.

## Funciones incluidas

- Carta visual con seis pizzas de ejemplo e imágenes 4:3.
- Selector grande de tamaño y cantidad para el mesero.
- Carrito por mesa y envío inmediato a cocina.
- Estados por pizza: pendiente, preparando, salió y entregada.
- Hora de salida automática e inalterable al pulsar **Pizza salió**.
- Cobro por efectivo, transferencia o tarjeta.
- Cierre diario con total vendido, efectivo esperado, cantidades y CSV.
- Administración de nombres, descripciones, precios, disponibilidad e imágenes.
- Modo oscuro para meseros y cocina; modo claro para administración.
- Token de soporte con diagnóstico local.
- Trabajo sin conexión en un solo equipo.
- Sincronización opcional entre teléfonos mediante Supabase.
- APK Android generado automáticamente con GitHub Actions.

## Acceso de la beta

El PIN inicial de administración es `1234`. Cámbialo desde **Administración → Ajustes** antes de usar la app en el negocio.

## Probar en un computador

Se necesita Node.js 20 o superior.

```bash
npm install
npm test
npm run serve
```

Abre `http://localhost:4173`. Los datos se guardan automáticamente en el navegador.

## Instalar el APK

Cada envío a la rama `main` ejecuta el flujo **Build Android APK**. Al terminar, el archivo instalable se encuentra en el artefacto `pizzaflow-beta-apk` de la ejecución más reciente.

El APK es una compilación beta de depuración. Android puede pedir autorización para instalar aplicaciones desde el navegador o la app de archivos.

## Usar varios teléfonos

1. Crea un proyecto en [Supabase](https://supabase.com/).
2. Ejecuta [`supabase/schema.sql`](supabase/schema.sql) en el editor SQL del proyecto.
3. En PizzaFlow abre **Administración → Ajustes**.
4. Activa la sincronización y pega la URL, la clave pública `anon` y un código único para la pizzería.
5. Repite exactamente esos datos en cada teléfono.

La política incluida está pensada para una beta cerrada y permite acceso mediante la clave pública. Para producción se recomienda agregar usuarios, roles y políticas más estrictas.

## Diseño

- Archivo de Figma: [PizzaFlow Beta](https://www.figma.com/design/t1MUqk0CGjxpGoWEnQ8oHn)
- Tokens de color, espaciado y tipografía: [`design/tokens.json`](design/tokens.json)

## Estructura

```text
www/                 App web móvil y recursos visuales
tests/               Pruebas de pedidos, cocina, cierre y sincronización
supabase/schema.sql  Base opcional para varios equipos
design/tokens.json   Sistema visual compartido con Figma
.github/workflows/   Construcción automática del APK
```

## Nota de beta

Antes de operar un turno real, prueba el flujo completo en los teléfonos del negocio y verifica la zona horaria, el método de cobro y la conexión. Haz el primer cierre con una caja de prueba.
