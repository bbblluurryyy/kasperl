#!/usr/bin/env python3
"""
Packt die Kasperl-MP3s verschlüsselt für die Web-App.

  python3 pack.py <MP3-Ordner> <App-Ordner> [--face kasperl.jpg] [--dedication widmung.txt] [--bitrate 64k]

- liest Titel/Album/Tracknummer/Cover aus den MP3s (ffprobe/ffmpeg nötig)
- rechnet die Audios auf <bitrate> mono herunter (spart Platz, für Hörspiele reicht das)
- verschlüsselt alles mit AES-256-GCM; Schlüssel = PBKDF2-SHA256(Passwort, Salt, 600000)
- schreibt <App-Ordner>/data/{config.json, lib.bin, *.bin}
Ohne Passwort ist im Ordner nur unlesbarer Datensalat.
"""
import argparse, getpass, hashlib, json, os, secrets, subprocess, sys, tempfile, pathlib
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ITER = 600_000

def probe(path):
    out = subprocess.run(["ffprobe","-v","quiet","-print_format","json","-show_format","-show_streams",str(path)],
                         capture_output=True, text=True).stdout
    j = json.loads(out or "{}")
    tags = {k.lower(): v for k, v in (j.get("format", {}).get("tags") or {}).items()}
    has_cover = any(s.get("codec_type") == "video" for s in j.get("streams", []))
    dur = float(j.get("format", {}).get("duration", 0) or 0)
    return tags, has_cover, dur

def num(s):
    try: return int(str(s).split("/")[0])
    except Exception: return 0

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src"); ap.add_argument("app")
    ap.add_argument("--face"); ap.add_argument("--dedication")
    ap.add_argument("--bitrate", default="64k", help="z.B. 64k; 'copy' = MP3s unverändert lassen")
    ap.add_argument("--password", help="nur für Tests; sonst wird gefragt")
    a = ap.parse_args()

    out = pathlib.Path(a.app) / "data"
    out.mkdir(parents=True, exist_ok=True)
    cfg_path = out / "config.json"
    if cfg_path.exists():
        cfg = json.loads(cfg_path.read_text())
    else:
        cfg = {"v": 1, "salt": secrets.token_hex(16), "iter": ITER}
    pw = a.password or getpass.getpass("Passwort: ")
    if not a.password and not cfg_path.exists() and getpass.getpass("Nochmal: ") != pw:
        sys.exit("Passwörter stimmen nicht überein.")
    key = hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(cfg["salt"]), cfg["iter"], 32)
    gcm = AESGCM(key)
    def enc(data: bytes, name: str):
        iv = secrets.token_bytes(12)
        (out / name).write_bytes(iv + gcm.encrypt(iv, data, None))

    # bestehende Bibliothek übernehmen (so kann man CDs nach und nach hinzufügen)
    lib = {"albums": {}, "dedication": None, "face": None}
    if (out / "lib.bin").exists():
        raw = (out / "lib.bin").read_bytes()
        try: lib = json.loads(gcm.decrypt(raw[:12], raw[12:], None))
        except Exception: sys.exit("Falsches Passwort für die bestehende Bibliothek.")

    files = sorted(p for p in pathlib.Path(a.src).rglob("*") if p.suffix.lower() in (".mp3", ".m4a"))
    tmp = pathlib.Path(tempfile.mkdtemp())
    for i, f in enumerate(files, 1):
        tags, has_cover, dur = probe(f)
        album = tags.get("album") or f.parent.name
        title = tags.get("title") or f.stem
        tid = hashlib.sha1(f"{album}|{title}|{f.stat().st_size}".encode()).hexdigest()[:16]
        alb = lib["albums"].setdefault(album, {"name": album, "cover": None, "tracks": []})
        if any(t["id"] == tid for t in alb["tracks"]):
            print(f"[{i}/{len(files)}] schon drin: {title}"); continue
        print(f"[{i}/{len(files)}] {album} – {title}")
        if a.bitrate == "copy" and f.suffix.lower() == ".mp3":
            audio = f.read_bytes()
        else:
            t = tmp / "a.mp3"
            subprocess.run(["ffmpeg","-v","error","-y","-i",str(f),"-map","0:a","-ac","1","-b:a",
                            a.bitrate if a.bitrate != "copy" else "96k","-map_metadata","-1",str(t)], check=True)
            audio = t.read_bytes()
        enc(audio, tid + ".bin")
        if has_cover and not alb["cover"]:
            c = tmp / "c.jpg"
            subprocess.run(["ffmpeg","-v","error","-y","-i",str(f),"-an","-frames:v","1","-vf","scale='min(600,iw)':-2",str(c)], check=True)
            cid = "c" + hashlib.sha1(album.encode()).hexdigest()[:15]
            enc(c.read_bytes(), cid + ".bin"); alb["cover"] = cid
        alb["tracks"].append({"id": tid, "title": title, "track": num(tags.get("track")),
                              "disc": num(tags.get("disc")), "dur": round(dur)})
    for alb in lib["albums"].values():
        alb["tracks"].sort(key=lambda t: (t["disc"], t["track"], t["title"]))

    if a.face:
        enc(pathlib.Path(a.face).read_bytes(), "face.bin"); lib["face"] = "face"
    if a.dedication:
        lib["dedication"] = pathlib.Path(a.dedication).read_text(encoding="utf-8")

    enc(json.dumps(lib, ensure_ascii=False).encode(), "lib.bin")
    cfg_path.write_text(json.dumps(cfg))
    n = sum(len(x["tracks"]) for x in lib["albums"].values())
    size = sum(p.stat().st_size for p in out.glob("*.bin")) / 1e6
    print(f"Fertig: {len(lib['albums'])} Alben, {n} Folgen, {size:.0f} MB in {out}")

if __name__ == "__main__":
    main()
