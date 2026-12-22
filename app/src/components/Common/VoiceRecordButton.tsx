import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Tooltip } from '@heroui/react';
import axiosInstance from '@/lib/axios';
import { getBlinkoEndpoint } from '@/lib/blinkoEndpoint';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { Icon } from '@/components/Common/Iconify/icons';

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function extFromMime(mime: string) {
  if (mime.includes('mp4')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  return 'webm';
}

/**
 * Mic button that records short voice audio, uploads it temporarily,
 * transcribes it via the configured AI audio model, and returns the text.
 */
export const VoiceRecordButton = ({
  onResult,
  className = '',
  size = 'sm',
}: {
  onResult: (text: string) => void;
  className?: string;
  size?: 'sm' | 'md';
}) => {
  const { t } = useTranslation();
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopStream = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  useEffect(() => () => stopStream(), []);

  const uploadAndTranscribe = async (blob: Blob, mime: string) => {
    const toast = RootStore.Get(ToastPlugin);
    if (!blob.size) return;
    setBusy(true);
    const tid = toast.loading(t('voice-transcribing'));
    try {
      const ext = extFromMime(mime);
      const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime || `audio/${ext}` });
      const formData = new FormData();
      formData.append('file', file);
      const uploadRes = await axiosInstance.post(getBlinkoEndpoint('/api/file/upload'), formData);
      const filePath = uploadRes.data?.filePath as string | undefined;
      if (!filePath) throw new Error(t('voice-upload-failed'));
      const res = await api.ai.speechToText.mutate({ filePath, cleanup: true });
      const text = res.text?.trim();
      if (text) {
        onResult(text);
        toast.success(t('voice-transcribed'));
      } else {
        toast.error(t('voice-empty'));
      }
    } catch (e: any) {
      const code = e?.data?.code ?? e?.shape?.data?.code;
      if (code === 'PRECONDITION_FAILED') toast.error(t('voice-not-configured'));
      else toast.error(e?.message ?? String(e));
    } finally {
      toast.dismiss(tid);
      setBusy(false);
    }
  };

  const toggle = async () => {
    const toast = RootStore.Get(ToastPlugin);
    if (busy) return;
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error(t('voice-unsupported'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        stopStream();
        setSeconds(0);
        void uploadAndTranscribe(blob, finalMime);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      stopStream();
      toast.error(t('voice-permission-denied'));
    }
  };

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <Tooltip content={recording ? t('voice-stop') : t('voice-record')}>
      <Button
        size={size}
        variant={recording ? 'flat' : 'light'}
        color={recording ? 'danger' : 'default'}
        isIconOnly={!recording}
        isLoading={busy}
        onPress={toggle}
        aria-label={recording ? t('voice-stop') : t('voice-record')}
        className={`h-7 min-w-7 ${recording ? 'px-2 animate-pulse' : ''} ${className}`}
      >
        <Icon icon={recording ? 'mingcute:stop-circle-fill' : 'mingcute:mic-line'} width={15} />
        {recording && <span className="ml-1 text-[11px] tabular-nums">{fmt(seconds)}</span>}
      </Button>
    </Tooltip>
  );
};
