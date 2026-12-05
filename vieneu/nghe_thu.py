"""Tạo một câu mẫu bằng giọng VieNeu-TTS để nghe thử.

    python nghe_thu.py "Hải Đăng" mau.wav ["câu muốn đọc"]

tools/gss.py gọi file này khi bấm "▶ Nghe thử giọng này" trên trang xưởng phim.
"""
import sys

def main():
    voice, out = sys.argv[1], sys.argv[2]
    text = sys.argv[3] if len(sys.argv) > 3 else 'Một trăm thiên tài Toán đấu một trăm thiên tài Lý. Đoán đi, bên nào thắng?'
    from vieneu import Vieneu
    import soundfile as sf
    tts = Vieneu()
    names = [vid for _, vid in tts.list_preset_voices()]
    resolve = getattr(tts, 'resolve_voice_name', None)
    if (resolve(voice) if resolve else (voice if voice in names else None)) is None:
        print(f'Không có giọng "{voice}". Các giọng: {", ".join(names)}', file=sys.stderr); sys.exit(2)
    sf.write(out, tts.infer(text, voice=voice), tts.sample_rate)

if __name__ == '__main__':
    main()
