// Prepara una base de datos nueva (por ejemplo la de Neon para Vercel) con los datos reales del recreo.
// Uso: npm run preparar-bd   (lee DATABASE_URL del .env)
// Crea las tablas si no existen y carga roles, las 15 mesas, la carta y el personal.
// No carga pedidos de prueba. Se puede correr varias veces: lo que ya existe no se toca.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const COSTO_BCRYPT = 12;

// Mesas del Recreo Chispa: salón 1-6, jardín 7-12, terraza 13-15.
const MESAS = Array.from({ length: 15 }, (_, i) => {
  const numero = i + 1;
  const zona = numero <= 6 ? 'Salón' : numero <= 12 ? 'Jardín' : 'Terraza';
  return { numero, zona };
});

const CATEGORIAS = ['Entradas', 'Platos de fondo', 'Bebidas', 'Postres'];

// Carta del recreo con precios en soles. stock = porciones por día (null = sin límite).
const CARTA = [
  ['Entradas', 'Papa a la huancaína', 'Con salsa de ají amarillo', 10, null],
  ['Entradas', 'Choclo con queso', null, 12, null],
  ['Platos de fondo', 'Trucha frita', 'Con arroz y ensalada', 28, null],
  ['Platos de fondo', 'Cuy chactado (media porción)', null, 45, null],
  ['Platos de fondo', 'Adobo', null, 22, null],
  ['Platos de fondo', 'Lomo saltado', null, 26, null],
  ['Bebidas', 'Chicha morada', 'Jarra', 15, null],
  ['Bebidas', 'Gaseosa 1.5 L', null, 10, null],
  ['Bebidas', 'Cerveza', null, 12, null],
  ['Postres', 'Mazamorra morada', null, 8, null],
  ['Postres', 'Gelatina', null, 5, null],
];

// Una cuenta por rol. Las contraseñas se generan al azar y solo se muestran una vez.
const PERSONAL = [
  ['admin', 'Administrador', 'ADMINISTRADOR'],
  ['cajero', 'Cajero', 'CAJERO'],
  ['cocina', 'Cocina', 'COCINA'],
  ['mozo', 'Mozo', 'MOZO'],
];

const leerSql = (archivo) => readFile(new URL(`../../database/${archivo}`, import.meta.url), 'utf8');
const contar = async (bd, tabla) => Number((await bd.query(`SELECT count(*) FROM ${tabla}`)).rows[0].count);

async function crearTablasSiFaltan(bd) {
  const { rows } = await bd.query("SELECT to_regclass('public.rol') AS existe");
  if (rows[0].existe) return console.log('Tablas: ya existían.');
  await bd.query(await leerSql('01_esquema.sql'));
  await bd.query(await leerSql('02_triggers.sql'));
  console.log('Tablas y triggers creados.');
}

async function cargarRoles(bd) {
  await bd.query(`INSERT INTO rol (nombre) VALUES ('ADMINISTRADOR'), ('CAJERO'), ('COCINA'), ('MOZO')
                  ON CONFLICT (nombre) DO NOTHING`);
}

async function cargarMesas(bd) {
  if (await contar(bd, 'mesa')) return console.log('Mesas: ya había mesas, no se cambiaron.');
  for (const { numero, zona } of MESAS) {
    await bd.query('INSERT INTO mesa (numero, zona) VALUES ($1, $2)', [numero, zona]);
  }
  console.log(`Mesas: ${MESAS.length} creadas (el código QR de cada una se genera al azar).`);
}

async function cargarCarta(bd) {
  if (await contar(bd, 'producto')) return console.log('Carta: ya había productos, no se cambiaron.');
  for (const [orden, nombre] of CATEGORIAS.entries()) {
    await bd.query('INSERT INTO categoria (nombre, orden) VALUES ($1, $2) ON CONFLICT (nombre) DO NOTHING', [nombre, orden + 1]);
  }
  for (const [categoria, nombre, descripcion, precio, stock] of CARTA) {
    await bd.query(
      `INSERT INTO producto (id_categoria, nombre, descripcion, precio, stock)
       SELECT id_categoria, $2, $3, $4, $5 FROM categoria WHERE nombre = $1`,
      [categoria, nombre, descripcion, precio, stock],
    );
  }
  console.log(`Carta: ${CARTA.length} productos cargados.`);
}

async function crearPersonal(bd) {
  if (await contar(bd, 'usuario')) return console.log('Personal: ya había usuarios, no se cambiaron.');
  const credenciales = [];
  for (const [usuario, nombre, rol] of PERSONAL) {
    const clave = randomBytes(9).toString('base64url'); // 12 caracteres al azar
    const hash = await bcrypt.hash(clave, COSTO_BCRYPT);
    await bd.query(
      `INSERT INTO usuario (id_rol, username, nombre, password_hash)
       SELECT id_rol, $1, $2, $3 FROM rol WHERE nombre = $4`,
      [usuario, nombre, hash, rol],
    );
    credenciales.push({ usuario, rol, 'contraseña': clave });
  }
  console.log('\nPersonal creado. Guarda estas contraseñas ahora: no se vuelven a mostrar.');
  console.table(credenciales);
}

if (!process.env.DATABASE_URL) {
  console.error('Falta DATABASE_URL en el .env (la cadena de conexión de la base).');
  process.exit(1);
}

const bd = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await bd.connect();
  await bd.query('BEGIN');
  await crearTablasSiFaltan(bd);
  await cargarRoles(bd);
  await cargarMesas(bd);
  await cargarCarta(bd);
  await crearPersonal(bd);
  await bd.query('COMMIT');
  console.log('\nBase lista.');
} catch (error) {
  await bd.query('ROLLBACK').catch(() => {});
  console.error(`No se pudo preparar la base: ${error.message}`);
  process.exitCode = 1;
} finally {
  await bd.end().catch(() => {});
}
