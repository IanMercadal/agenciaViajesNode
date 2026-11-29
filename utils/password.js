import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// Contraseñas cifradas con scrypt (incluido en Node, sin dependencias).
// Formato guardado: scrypt$<sal en hex>$<hash en hex>

const scryptAsync = promisify(scrypt);
const LONGITUD_CLAVE = 64;

export const FORMATO_HASH = /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/;

export const cifrarPassword = async password => {
    const sal = randomBytes(16).toString('hex');
    const hash = await scryptAsync(password, sal, LONGITUD_CLAVE);
    return `scrypt$${sal}$${hash.toString('hex')}`;
};

export const comprobarPassword = async (password, guardado) => {
    if (typeof password !== 'string' || typeof guardado !== 'string' || !FORMATO_HASH.test(guardado)) {
        return false;
    }
    const [, sal, hashGuardado] = guardado.split('$');
    const hash = await scryptAsync(password, sal, LONGITUD_CLAVE);
    // Comparación en tiempo constante
    return timingSafeEqual(hash, Buffer.from(hashGuardado, 'hex'));
};
