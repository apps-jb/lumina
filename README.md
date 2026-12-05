# Lumina

App web para las rentas de los apartamentos y los gastos de la obra. La base de datos es la hoja
**Gastos construcción** de Google Sheets (las mismas pestañas y columnas que usa AppSheet).

- `apps-script/` es lo que corre en Google Apps Script. Cada cambio que llega a `main` se publica solo (ver `.github/workflows/apps-script.yml`).
- `index.html` (+ `sw.js` e íconos) es la página de GitHub Pages que abre la app a pantalla completa y la deja instalar en el celular.
- `test/test.js` prueba los cálculos de dinero: `node test/test.js`.

## Qué hace

- **Arriendos (dashboard)**: filtro por año y mes, dinero en cada cuenta, ingresos, gastos, utilidad y fondo en tarjetas, gráfico de ingresos por mes y por apartamento, quién pagó el mes y el **cierre de mes**.
- **Cierre de mes**: primero el traslado obligatorio al fondo de emergencias (10 % sugerido, Nu → Bolsillo Nu), después el reparto a socios. El mes queda bloqueado 🔒; solo Julián puede **reabrirlo** (eso borra el fondo y el reparto de ese mes para volver a hacerlos) y sacar el **PDF del cierre** (queda en la carpeta `Lumina Cierres` de Drive).
- **Registros**: pagos (la fecha de registro se pone sola; el periodo se elige con mes y año), apartamentos e inquilinos.
- **Obra (dashboard)**: aparte de los arriendos. Total, gráficos por mes, concepto y tipo, buscador y foto de la factura.
- **Cuentas**: movimientos por cuenta, gastos, repartos a socios y fondo.
- **🔔 Avisos**: lo último registrado (pagos, gastos y gastos de obra) con una descripción corta.
- **Permisos**: el link de Julián puede cambiar todo; el link de Caro y David solo deja ver (el servidor también lo bloquea).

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
   En el **Registro de ejecución** aparecen dos links: el tuyo (puedes cambiar todo) y el de Caro y David (solo ven). Guárdalos.

### Para instalarla como app en el celular (opcional)

GitHub Pages gratis solo funciona con repos públicos (el código no tiene tus datos ni tu clave).
Settings → General → **Change visibility → Public**; luego Settings → **Pages** → Branch `main` / `root`.
Cambia la línea `APP` de `index.html` por tu link `/exec` (sin `?k=`), y abre `https://apps-jb.github.io/lumina/?k=TU_CLAVE`.
