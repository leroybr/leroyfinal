import { ListingType, Property, PropertyType } from '../types';

export const MAX_PROPERTY_CODE_LENGTH = 7;
export const PROPERTY_CODE_REGEX = /^[A-Z0-9]{1,7}$/;

/**
 * Sanitiza un código para garantizar formato alfanumérico estricto en mayúsculas de máximo 7 caracteres.
 */
export function sanitizePropertyCode(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, MAX_PROPERTY_CODE_LENGTH);
}

/**
 * Valida si el código cumple con formato alfanumérico A-Z / 0-9 de 1 a 7 caracteres.
 */
export function isValidPropertyCode(code: string | undefined | null): boolean {
  if (!code) return false;
  return PROPERTY_CODE_REGEX.test(code);
}

function getTypePrefix(type: PropertyType | string): string {
  const normalized = String(type || '').toLowerCase();
  if (normalized.includes('casa') || normalized === 'house') return 'C';
  if (normalized.includes('departamento') || normalized === 'apartment') return 'D';
  if (normalized.includes('terreno') || normalized === 'land') return 'T';
  if (normalized.includes('parcela') || normalized === 'parcel') return 'P';
  if (normalized.includes('bodega') || normalized === 'warehouse') return 'B';
  if (normalized.includes('local') || normalized.includes('comercial') || normalized === 'commercial') return 'L';
  return 'X';
}

function getListingPrefix(listingType: ListingType | string): string {
  const normalized = String(listingType || '').toLowerCase();
  if (normalized.includes('arriendo') || normalized === 'rent') return 'A';
  return 'V';
}

/**
 * Genera un código alfanumérico único de exactamente 7 caracteres:
 * LR + [Tipo: C/D/T/P/B/L] + [Operación: V/A] + [3 dígitos o sufijo alfanumérico]
 * Ejemplo: LRCV101 (LeRoy · Casa · Venta · 101)
 */
export function generatePropertyCode(
  type: PropertyType | string,
  listingType: ListingType | string,
  existingProperties: Property[] = [],
  excludePropertyId?: string
): string {
  const prefix = `LR${getTypePrefix(type)}${getListingPrefix(listingType)}`;
  const usedCodes = new Set(
    existingProperties
      .filter((p) => p.id !== excludePropertyId)
      .map((p) => getEffectivePropertyCode(p))
  );

  for (let num = 101; num <= 999; num++) {
    const candidate = `${prefix}${num}`;
    if (!usedCodes.has(candidate)) {
      return candidate;
    }
  }

  // Respaldo alfanumérico si los 899 correlativos del mismo tipo/operación estuvieran ocupados
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let attempt = 0; attempt < 500; attempt++) {
    let suffix = '';
    for (let i = 0; i < 3; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const candidate = `${prefix}${suffix}`;
    if (!usedCodes.has(candidate)) {
      return candidate;
    }
  }

  return `${prefix}99Z`.slice(0, MAX_PROPERTY_CODE_LENGTH);
}

/**
 * Obtiene el código de la propiedad o calcula uno determinístico de 7 caracteres
 * para propiedades antiguas que aún no tienen el campo guardado en base de datos.
 */
export function getEffectivePropertyCode(property: Property): string {
  const clean = sanitizePropertyCode(property.code);
  if (clean && isValidPropertyCode(clean)) {
    return clean;
  }

  const prefix = `LR${getTypePrefix(property.type)}${getListingPrefix(property.listingType)}`;
  const seedStr = String(property.id || property.title || '0');
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) % 46656; // 36^3
  }
  const suffix = hash.toString(36).toUpperCase().padStart(3, '0').slice(-3);
  return `${prefix}${suffix}`.slice(0, MAX_PROPERTY_CODE_LENGTH);
}
