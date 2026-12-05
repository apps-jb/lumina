// Prueba la lógica de dinero de Code.gs con datos reales de la hoja (nov 2026). Correr: node test/test.js
const fs = require('fs'), assert = require('assert'), vm = require('vm');
const ctx = {}; vm.runInNewContext(fs.readFileSync(__dirname + '/../apps-script/Code.gs', 'utf8'), ctx);
const d = {
  PagosArriendos: [
    { Periodo: '2026-11-01', ValorPagado: 700000 }, { Periodo: '2026-11-01', ValorPagado: 500000 },
    { Periodo: '2026-11-01', ValorPagado: 770000 }, { Periodo: '2026-12-01', ValorPagado: 700000 }],
  Gastos: [], DistribucionesSocios: [{ Periodo: '2026-10-01' }],
  Socios: [{ ID: 'soc01', Socio: 'JulCa', Porcentaje: 0.5, Activo: true }, { ID: 'soc02', Socio: 'David', Porcentaje: '50%', Activo: 'TRUE' }],
};
const c = ctx.calcDistribucion(d, '2026-11', 10);
assert.strictEqual(c.ingresos, 1970000); assert.strictEqual(c.fondo, 197000);
assert.deepStrictEqual(c.socios.map(s => s.valor), [886500, 886500]);   // igual a lo que quedó en DistribucionesSocios
assert.strictEqual(c.yaHecho, false);
assert.strictEqual(ctx.calcDistribucion(d, '2026-10', 10).yaHecho, true);
d.Gastos.push({ Fecha: '2026-11-15', valor: 170000 });
assert.strictEqual(ctx.calcDistribucion(d, '2026-11', 10).utilidad, 1800000);
assert.strictEqual(ctx.fechaTexto_('10/1/2026'), '2026-10-01');
assert.strictEqual(ctx.fechaTexto_('Luz'), 'Luz');
assert.strictEqual(ctx.pct_('50%'), 0.5); assert.strictEqual(ctx.pct_(50), 0.5); assert.strictEqual(ctx.pct_(1), 1);
console.log('ok');
