"""Tạo giọng đọc VieNeu-TTS cho video Game So Sánh.

Cách chạy:
    pip install vieneu
    python lam_giong.py jobs/toan-ly.json
    python lam_giong.py jobs/toan-ly.json --voice "Hải Đăng"
    python lam_giong.py --list            (xem danh sách giọng — cũng có trong giong.json)

Kết quả: file giong_<id>.zip — gửi file này vào chat cho Claude.
"""
import argparse, json, os, shutil, sys

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('job', nargs='?')
    ap.add_argument('--voice', default='Thiện Minh')
    ap.add_argument('--list', action='store_true')
    a = ap.parse_args()
    from vieneu import Vieneu
    import soundfile as sf
    tts = Vieneu()  # VieNeu-TTS v3 Turbo, chạy CPU (ONNX), lần đầu sẽ tự tải mô hình
    if a.list or not a.job:
        for label, vid in tts.list_preset_voices():
            print(f'  {vid:16s} {label}')
        return
    names = [vid for _, vid in tts.list_preset_voices()]
    resolve = getattr(tts, 'resolve_voice_name', None)
    if (resolve(a.voice) if resolve else (a.voice if a.voice in names else None)) is None:
        print(f'Không có giọng "{a.voice}". Chạy: python lam_giong.py --list'); sys.exit(2)
    job = json.load(open(a.job, encoding='utf-8'))
    out = f"giong_{job['id']}"
    os.makedirs(out, exist_ok=True)
    manifest = {'id': job['id'], 'voice': a.voice, 'sample_rate': tts.sample_rate, 'files': []}
    total = sum(len(s['lines']) for s in job['scenes']); n = 0
    for si, scene in enumerate(job['scenes']):
        for k, (say, show) in enumerate(scene['lines']):
            n += 1
            print(f'[{n}/{total}] {say}')
            wav = tts.infer(say, voice=a.voice)
            fn = f's{si:02d}_{k:02d}.wav'
            sf.write(os.path.join(out, fn), wav, tts.sample_rate)
            manifest['files'].append({'scene': si, 'k': k, 'file': fn, 'say': say, 'show': show})
    json.dump(manifest, open(os.path.join(out, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    shutil.make_archive(out, 'zip', out)
    print(f'\nXong! Gửi file {out}.zip vào chat cho Claude.')

if __name__ == '__main__':
    main()
