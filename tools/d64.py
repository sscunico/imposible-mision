"""Lector de imágenes D64 (1541, 35 pistas). Lista el directorio, extrae los archivos y calcula hashes.
Uso: py -3 tools/d64.py imagen.d64 [carpeta_salida]"""
import sys, os, hashlib

SECTORS = [21]*17 + [19]*7 + [18]*6 + [17]*5   # pistas 1-35

def offset(track, sector):
    return (sum(SECTORS[:track-1]) + sector) * 256

def read_chain(img, t, s, limit=800):
    data, chain = bytearray(), []
    while t != 0 and len(chain) < limit:
        if t < 1 or t > 35 or s >= SECTORS[t-1]:
            raise ValueError(f"enlace inválido {t}/{s}")
        blk = img[offset(t, s):offset(t, s)+256]
        chain.append((t, s))
        nt, ns = blk[0], blk[1]
        data += blk[2:] if nt != 0 else blk[2:ns+1]
        t, s = nt, ns
    return bytes(data), chain

def petscii(b):
    return ''.join(chr(c) if 32 <= c < 127 else ('·' if c == 0xA0 else f'{{{c:02x}}}') for c in b)

def main():
    path = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else None
    img = open(path, 'rb').read()
    print(f"imagen: {path} ({len(img)} bytes) sha256 {hashlib.sha256(img).hexdigest()}")
    bam = img[offset(18, 0):offset(18, 0)+256]
    print(f"nombre del disco: '{petscii(bam[0x90:0xA0]).rstrip('·')}' id: '{petscii(bam[0xA2:0xA7])}'")
    used = set()
    free_total = 0
    for t in range(1, 36):
        e = bam[4*t:4*t+4]
        free_total += e[0] if t != 18 else 0
    print(f"bloques libres según BAM: {free_total}")
    # directorio
    t, s = bam[0], bam[1]
    files = []
    dirchain = []
    while t:
        blk = img[offset(t, s):offset(t, s)+256]; dirchain.append((t, s))
        for i in range(8):
            e = blk[i*32:(i+1)*32]
            typ = e[2]
            if typ == 0: continue
            name = petscii(e[5:21]).rstrip('·')
            files.append((typ, name, e[3], e[4], e[30] | (e[31] << 8)))
        t, s = blk[0], blk[1]
    used.update(dirchain); used.add((18, 0))
    types = {0: 'DEL', 1: 'SEQ', 2: 'PRG', 3: 'USR', 4: 'REL'}
    if out: os.makedirs(out, exist_ok=True)
    for typ, name, ft, fs, blocks in files:
        try:
            data, chain = read_chain(img, ft, fs)
        except ValueError as ex:
            print(f"  {types.get(typ & 7, '?')}{'' if typ & 0x80 else '*'} '{name}' {blocks} bloques: {ex}"); continue
        used.update(chain)
        la = data[0] | (data[1] << 8) if len(data) >= 2 else 0
        h = hashlib.sha256(data).hexdigest()
        print(f"  {types.get(typ & 7,'?')} '{name}' {blocks} bloques, inicio {ft}/{fs}, {len(data)} bytes, carga ${la:04X}-${la+len(data)-3:04X}, sha256 {h[:16]}…")
        if out:
            fn = ''.join(c if c.isalnum() or c in ' -_.' else '_' for c in name).strip() or 'sin_nombre'
            open(os.path.join(out, fn + '.prg'), 'wb').write(data)
    # sectores con datos fuera de los archivos
    extra = []
    for t in range(1, 36):
        for s in range(SECTORS[t-1]):
            if (t, s) in used: continue
            blk = img[offset(t, s):offset(t, s)+256]
            if any(blk) and not all(b == blk[0] for b in blk):
                extra.append((t, s))
    print(f"sectores con datos fuera de los archivos: {len(extra)}")
    if extra:
        print("  " + ' '.join(f"{t}/{s}" for t, s in extra[:120]))

main()
