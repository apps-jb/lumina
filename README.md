# Lumina

App web para las rentas de los apartamentos y los gastos de la obra. La base de datos es la hoja
**Gastos construcción** de Google Sheets (las mismas pestañas y columnas que usa AppSheet).

- `apps-script/` es lo que corre en Google Apps Script. Cada cambio que llega a `main` se publica solo (ver `.github/workflows/apps-script.yml`).
- `index.html` (+ `sw.js` e íconos) es la página de GitHub Pages que abre la app a pantalla completa y la deja instalar en el celular.
- `test/test.js` prueba los cálculos de dinero: `node test/test.js`.

## Qué hace

- **Inicio**: saldo de cada cuenta, fondo de emergencias, total de la obra, quién pagó el arriendo del mes y la utilidad del mes, con el botón **Distribuir a socios** (10 % al fondo sugerido, el resto según el % de cada socio).
- **Arriendos**: pagos, apartamentos e inquilinos. Al registrar un pago se crea solo su ingreso en Cuenta.
- **Obra**: gastos de construcción con total por concepto, buscador y foto de la factura (se guarda en la carpeta `GastosConstruccion_Images` de Drive).
- **Cuentas**: movimientos por cuenta, gastos de los arriendos, distribuciones a socios y fondo.

Funciona sin internet para mirar (usa la última copia guardada en el aparato). Para guardar necesita internet.

## Instalación (una sola vez)

1. En [script.google.com](https://script.google.com) → **Nuevo proyecto**, llámalo `Lumina`.
2. ⚙️ **Configuración del proyecto** → copia el **ID de la secuencia de comandos**.
3. **Implementar → Nueva implementación → ⚙️ Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**. Implementar y copia el **ID de implementación**.
4. En GitHub: este repo → **Settings → Secrets and variables → Actions → New repository secret**:
   - `SCRIPT_ID` = el ID del paso 2
   - `DEPLOYMENT_ID` = el ID del paso 3
   - `CLASPRC_JSON` = el mismo valor que pusiste en el repo `vma`
5. Pestaña **Actions → Publicar en Apps Script → Run workflow**. Debe quedar en verde ✅.
6. En el editor de Apps Script recarga la página, abre `Code.gs`, elige `crearClave` y dale **▶ Ejecutar**. Acepta los permisos.
   En el **Registro de ejecución** aparece tu link con la clave (`.../exec?k=...`). Guárdalo: es tu entrada a la app.

### Para instalarla como app en el celular (opcional)

GitHub Pages gratis solo funciona con repos públicos (el código no tiene tus datos ni tu clave).
Settings → General → **Change visibility → Public**; luego Settings → **Pages** → Branch `main` / `root`.
Cambia la línea `APP` de `index.html` por tu link `/exec` (sin `?k=`), y abre `https://apps-jb.github.io/lumina/?k=TU_CLAVE`.
