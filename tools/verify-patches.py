"""Check the patch stack against an existing local Chromium Git checkout; no network or checkout mutation."""
from pathlib import Path
import hashlib, json, subprocess, sys, tempfile
ROOT=Path(__file__).resolve().parents[1]
manifest=json.loads((ROOT/"UPSTREAM.json").read_text(encoding="utf-8"))
def digest(data): return hashlib.sha256(data).hexdigest()
def normalized(data): return data.replace(b"\r\n",b"\n")
def run(*args): return subprocess.check_output(args)
def main():
    if len(sys.argv)!=2: raise SystemExit("Usage: python tools/verify-patches.py /path/to/chromium/src")
    checkout=Path(sys.argv[1]).resolve()
    revision=manifest["revision"]
    assert run("git","-C",str(checkout),"rev-parse","HEAD").decode().strip()==revision,"Checkout revision mismatch"
    with tempfile.TemporaryDirectory(prefix="chromium-tile-trace-verify-") as directory:
        stage=Path(directory)
        for name,sha in manifest["base_sha256"].items():
            part=Path(name); assert not part.is_absolute() and ".." not in part.parts
            data=normalized(run("git","-C",str(checkout),"show",revision+":"+name))
            assert digest(data)==sha,name
            dst=stage/part;dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(data)
        for p in manifest["patches"]:
            filename=ROOT/"patches"/p["patch"]
            assert digest(filename.read_bytes())==p["sha256"],filename
            subprocess.run(["git","-c","core.autocrlf=false","-C",str(stage),"apply","--check",str(filename)],check=True)
            subprocess.run(["git","-c","core.autocrlf=false","-C",str(stage),"apply",str(filename)],check=True)
        for name,sha in manifest["patched_sha256"].items():
            assert digest((stage/name).read_bytes())==sha,name
    print("Verified all",len(manifest["patches"]),"patches and",len(manifest["patched_sha256"]),"exact final source files.")
if __name__=="__main__": main()
