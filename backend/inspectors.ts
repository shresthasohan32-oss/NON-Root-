import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type {
  ApkMetadata,
  ImageInspectionResult,
  ModuleZipInspection,
  PartitionCategory,
} from '../shared/types.js';

export function computeSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const buf = fs.readFileSync(filePath);
  hash.update(buf);
  return hash.digest('hex');
}

/**
 * Lightweight Android Binary XML (AXML) string-pool + manifest attribute extractor.
 * Extracts package, versionName, versionCode, sdk versions, and permissions from compiled AndroidManifest.xml.
 */
function parseBinaryAndroidManifest(buf: Buffer): {
  packageName: string | null;
  appName: string | null;
  versionName: string | null;
  versionCode: string | null;
  minSdk: string | null;
  targetSdk: string | null;
  permissions: string[];
} {
  const result = {
    packageName: null as string | null,
    appName: null as string | null,
    versionName: null as string | null,
    versionCode: null as string | null,
    minSdk: null as string | null,
    targetSdk: null as string | null,
    permissions: [] as string[],
  };

  if (buf.length < 16 || buf.readUInt16LE(0) !== 0x0003) {
    return result;
  }

  // Locate String Pool chunk (type 0x0001)
  const strings: string[] = [];
  let offset = 8;
  while (offset + 8 <= buf.length) {
    const chunkType = buf.readUInt16LE(offset);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkSize < 8 || offset + chunkSize > buf.length) break;

    if (chunkType === 0x0001 && offset + 28 <= buf.length) {
      const stringCount = buf.readUInt32LE(offset + 8);
      const flags = buf.readUInt32LE(offset + 16);
      const stringsStart = buf.readUInt32LE(offset + 20);
      const isUtf8 = (flags & (1 << 8)) !== 0;

      for (let i = 0; i < stringCount; i++) {
        const strOffsetPos = offset + 28 + i * 4;
        if (strOffsetPos + 4 > buf.length) break;
        const relOffset = buf.readUInt32LE(strOffsetPos);
        let pos = offset + stringsStart + relOffset;
        if (pos >= offset + chunkSize) {
          strings.push('');
          continue;
        }
        if (isUtf8) {
          // skip utf16 length (1 or 2 bytes)
          const b1 = buf[pos++];
          if ((b1 & 0x80) !== 0 && pos < buf.length) pos++;
          let byteLen = buf[pos++];
          if ((byteLen & 0x80) !== 0 && pos < buf.length) {
            byteLen = ((byteLen & 0x7f) << 8) | buf[pos++];
          }
          const end = Math.min(pos + byteLen, offset + chunkSize);
          strings.push(buf.subarray(pos, end).toString('utf8'));
        } else {
          if (pos + 2 > buf.length) {
            strings.push('');
            continue;
          }
          let charLen = buf.readUInt16LE(pos);
          pos += 2;
          if ((charLen & 0x8000) !== 0 && pos + 2 <= buf.length) {
            charLen = ((charLen & 0x7fff) << 16) | buf.readUInt16LE(pos);
            pos += 2;
          }
          const end = Math.min(pos + charLen * 2, offset + chunkSize);
          strings.push(buf.subarray(pos, end).toString('utf16le'));
        }
      }
    } else if (chunkType === 0x0102 && offset + 36 <= buf.length) {
      // XML Start Element
      const nameIdx = buf.readInt32LE(offset + 20);
      const tagName = nameIdx >= 0 && nameIdx < strings.length ? strings[nameIdx] : '';
      const attrCount = buf.readUInt16LE(offset + 28);
      const attrStart = offset + 36;

      for (let a = 0; a < attrCount; a++) {
        const aOff = attrStart + a * 20;
        if (aOff + 20 > offset + chunkSize) break;
        const attrNameIdx = buf.readInt32LE(aOff + 4);
        const rawValIdx = buf.readInt32LE(aOff + 8);
        const dataType = buf[aOff + 15];
        const dataVal = buf.readInt32LE(aOff + 16);

        const attrName = attrNameIdx >= 0 && attrNameIdx < strings.length ? strings[attrNameIdx] : '';
        const strVal =
          rawValIdx >= 0 && rawValIdx < strings.length
            ? strings[rawValIdx]
            : dataType === 0x03 && dataVal >= 0 && dataVal < strings.length
            ? strings[dataVal]
            : null;
        const intVal = dataType === 0x10 || dataType === 0x11 ? String(dataVal) : null;

        if (tagName === 'manifest') {
          if (attrName === 'package' && strVal) result.packageName = strVal;
          if (attrName === 'versionName' && strVal) result.versionName = strVal;
          if (attrName === 'versionCode' && (strVal || intVal)) {
            result.versionCode = strVal || intVal;
          }
        } else if (tagName === 'uses-sdk') {
          if (attrName === 'minSdkVersion' && (strVal || intVal)) {
            result.minSdk = strVal || intVal;
          }
          if (attrName === 'targetSdkVersion' && (strVal || intVal)) {
            result.targetSdk = strVal || intVal;
          }
        } else if (tagName === 'application') {
          if (attrName === 'label' && strVal) {
            result.appName = strVal;
          }
        } else if (tagName === 'uses-permission') {
          if (attrName === 'name' && strVal && !result.permissions.includes(strVal)) {
            result.permissions.push(strVal);
          }
        }
      }
    }

    offset += chunkSize;
  }

  return result;
}

export function inspectApkFile(filePath: string, originalFileName?: string): ApkMetadata {
  const stats = fs.statSync(filePath);
  const sha256 = computeSha256(filePath);
  const fileName = originalFileName || path.basename(filePath);

  const zip = new AdmZip(filePath);
  const entries = zip.getEntries();
  const manifestEntry = entries.find((e) => e.entryName === 'AndroidManifest.xml');
  const hasDex = entries.some((e) => /^classes\d*\.dex$/.test(e.entryName));
  const hasSignature = entries.some(
    (e) =>
      e.entryName.startsWith('META-INF/') &&
      (e.entryName.endsWith('.RSA') || e.entryName.endsWith('.DSA') || e.entryName.endsWith('.EC'))
  );

  let parsed = {
    packageName: null as string | null,
    appName: null as string | null,
    versionName: null as string | null,
    versionCode: null as string | null,
    minSdk: null as string | null,
    targetSdk: null as string | null,
    permissions: [] as string[],
  };

  if (manifestEntry) {
    const manifestBuf = manifestEntry.getData();
    parsed = parseBinaryAndroidManifest(manifestBuf);
  }

  return {
    fileName,
    fileSize: stats.size,
    sha256,
    packageName: parsed.packageName,
    appName: parsed.appName || parsed.packageName || fileName.replace(/\.apk$/i, ''),
    versionName: parsed.versionName,
    versionCode: parsed.versionCode,
    minSdk: parsed.minSdk,
    targetSdk: parsed.targetSdk,
    permissions: parsed.permissions.slice(0, 20),
    hasAndroidManifest: Boolean(manifestEntry),
    hasDex,
    hasSignature,
  };
}

export function inspectModuleZip(filePath: string, originalFileName?: string): ModuleZipInspection {
  const stats = fs.statSync(filePath);
  const sha256 = computeSha256(filePath);
  const fileName = originalFileName || path.basename(filePath);

  const zip = new AdmZip(filePath);
  const entries = zip.getEntries();
  const propEntry = entries.find((e) => e.entryName === 'module.prop');
  const hasCustomizeSh = entries.some((e) => e.entryName === 'customize.sh');
  const hasUpdateBinary = entries.some(
    (e) => e.entryName === 'META-INF/com/google/android/update-binary'
  );

  const props: Record<string, string> = {};
  if (propEntry) {
    const raw = propEntry.getData().toString('utf8');
    for (const line of raw.split(/\r?\n/)) {
      const idx = line.indexOf('=');
      if (idx > 0 && !line.trim().startsWith('#')) {
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim();
        props[key] = val;
      }
    }
  }

  const warnings: string[] = [];
  if (!propEntry) warnings.push('Missing module.prop at archive root.');
  if (!hasUpdateBinary && !hasCustomizeSh) {
    warnings.push('Neither customize.sh nor update-binary installer script found.');
  }

  return {
    fileName,
    fileSize: stats.size,
    sha256,
    isValidModuleZip: Boolean(propEntry && props.id),
    id: props.id || null,
    name: props.name || null,
    version: props.version || null,
    versionCode: props.versionCode || null,
    author: props.author || null,
    description: props.description || null,
    hasCustomizeSh,
    hasUpdateBinary,
    warnings,
  };
}

export function inspectPartitionImage(
  filePath: string,
  category: PartitionCategory,
  originalFileName?: string
): ImageInspectionResult {
  const stats = fs.statSync(filePath);
  const sha256 = computeSha256(filePath);
  const fileName = originalFileName || path.basename(filePath);

  const fd = fs.openSync(filePath, 'r');
  const header = Buffer.alloc(Math.min(4096, stats.size));
  fs.readSync(fd, header, 0, header.length, 0);
  fs.closeSync(fd);

  const magic8 = header.subarray(0, 8).toString('ascii');
  const magic4 = header.subarray(0, 4).toString('ascii');
  const magicHex = header.subarray(0, 8).toString('hex').toUpperCase();
  const sparseMagic = header.length >= 4 ? header.readUInt32LE(0) : 0;

  let detectedFormat = 'Unknown / Raw Binary';
  let compatible = false;
  const warnings: string[] = [];
  const details: Record<string, string> = {};

  if (magic8 === 'ANDROID!') {
    detectedFormat = 'Android Boot Image (ANDROID!)';
    const headerVersion = header.length >= 44 ? header.readUInt32LE(40) : 0;
    const pageSize = header.length >= 40 ? header.readUInt32LE(36) : 0;
    details['Boot Header Version'] = String(headerVersion);
    details['Page Size'] = pageSize > 0 ? `${pageSize} bytes` : 'v3/v4 default (4096 bytes)';
    compatible = ['boot.img', 'init_boot.img', 'vendor_boot.img'].includes(category);
    if (!compatible) {
      warnings.push(`ANDROID! boot image header does not match target category ${category}.`);
    }
  } else if (magic4 === 'VNDR') {
    detectedFormat = 'Android Vendor Boot Image (VNDRBOOT)';
    compatible = category === 'vendor_boot.img';
    if (!compatible) {
      warnings.push(`VNDRBOOT header only matches vendor_boot.img, not ${category}.`);
    }
  } else if (magic4 === 'AVB0') {
    detectedFormat = 'Android Verified Boot Metadata (AVB0)';
    compatible = category === 'vbmeta.img';
    const algoType = header.length >= 20 ? header.readUInt32BE(16) : 0;
    details['AVB Algorithm ID'] = String(algoType);
    if (!compatible) {
      warnings.push(`AVB0 metadata image is intended for vbmeta.img, not ${category}.`);
    }
  } else if (sparseMagic === 0x3aff26ed) {
    detectedFormat = 'Android Sparse Image (0x3AFF26ED)';
    const blkSz = header.length >= 16 ? header.readUInt32LE(12) : 0;
    const totalBlks = header.length >= 20 ? header.readUInt32LE(16) : 0;
    details['Sparse Block Size'] = `${blkSz} bytes`;
    details['Total Blocks'] = String(totalBlks);
    compatible = ['system.img', 'super.img'].includes(category);
    if (!compatible) {
      warnings.push(`Sparse image format is typically used for system/super partitions, verify before targeting ${category}.`);
    }
  } else {
    warnings.push('No standard ANDROID!, VNDRBOOT, AVB0, or Sparse header signature detected at offset 0.');
  }

  const pageAligned = stats.size > 0 && stats.size % 4096 === 0;
  if (!pageAligned) {
    warnings.push('Image byte size is not 4096-byte page aligned.');
  }
  if (stats.size < 4096) {
    warnings.push('File size is unusually small for a valid Android partition image.');
  }

  const integrityValid = stats.size >= 4096 && (compatible || detectedFormat !== 'Unknown / Raw Binary');

  return {
    fileName,
    fileSize: stats.size,
    sha256,
    category,
    detectedFormat,
    magicSignature: magicHex,
    compatible,
    integrityValid,
    pageAligned,
    warnings,
    details,
  };
}
