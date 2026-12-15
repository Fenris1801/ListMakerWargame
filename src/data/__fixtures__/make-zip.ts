import { zipSync, strToU8 } from 'fflate';

/** Zip a single XML string as one entry, as BSData `.catz`/`.gstz` do. */
export function zipSingle(name: string, xml: string): Uint8Array {
  return zipSync({ [name]: strToU8(xml) });
}
