import { useEffect, useRef, useState } from 'react';
import type { HubConnection } from '@microsoft/signalr';
import { Lock, MessageSquare, Moon, Send, Settings, Trash2 } from 'lucide-react';
import { api, createChatConnection, getErrorMessage } from '../../api/client';
import { ROLE_LABELS, type ChatMessageDto, type ChatRoomDto, type ChatSettingsDto, type Role } from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Spinner,
  formatTime,
  inputClass,
  labelClass,
} from '../../components/Ui';

function isInQuietHoursUtc(s: ChatSettingsDto): boolean {
  if (!s.quietHoursStart || !s.quietHoursEnd || s.quietHoursStart === s.quietHoursEnd) return false;
  const now = new Date();
  const cur = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
  return s.quietHoursStart < s.quietHoursEnd
    ? cur >= s.quietHoursStart && cur < s.quietHoursEnd
    : cur >= s.quietHoursStart || cur < s.quietHoursEnd;
}

export function ChatPage() {
  const user = useAuthStore((s) => s.user);
  const isStaff = user?.role === 'Director' || user?.role === 'Teacher';

  const [rooms, setRooms] = useState<ChatRoomDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [announcementOnly, setAnnouncementOnly] = useState(false);
  const [quietStart, setQuietStart] = useState('');
  const [quietEnd, setQuietEnd] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const connRef = useRef<HubConnection | null>(null);
  const joinedRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api.get<ChatRoomDto[]>('/chat/rooms')
      .then((r) => {
        setRooms(r.data);
        if (r.data.length > 0) setSelectedId(r.data[0].classId);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  // SignalR connection
  useEffect(() => {
    const conn = createChatConnection();
    connRef.current = conn;

    conn.on('ReceiveMessage', (msg: ChatMessageDto) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        if (joinedRef.current !== msg.classId) return prev;
        return [...prev, msg];
      });
      setRooms((prev) =>
        prev.map((r) =>
          r.classId === msg.classId
            ? { ...r, lastMessageAtUtc: msg.sentAtUtc, lastMessagePreview: msg.body.slice(0, 80) }
            : r,
        ),
      );
    });

    conn.on('MessageDeleted', (payload: { messageId: string; classId: string }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === payload.messageId ? { ...m, isDeleted: true, body: '' } : m)),
      );
    });

    conn.on('SettingsChanged', (settings: ChatSettingsDto) => {
      setRooms((prev) =>
        prev.map((r) => {
          if (r.classId !== settings.classId) return r;
          const canWrite = isStaff || (!settings.announcementOnly && !isInQuietHoursUtc(settings));
          return { ...r, settings, canWriteNow: canWrite };
        }),
      );
    });

    conn.start().then(() => {
      if (joinedRef.current) {
        void conn.invoke('JoinClass', joinedRef.current).catch(() => {});
      }
    }).catch(() => {});

    return () => {
      void conn.stop();
      connRef.current = null;
    };
  }, [isStaff]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const prev = joinedRef.current;
    joinedRef.current = selectedId;

    const conn = connRef.current;
    if (conn && conn.state === 'Connected') {
      if (prev && prev !== selectedId) void conn.invoke('LeaveClass', prev).catch(() => {});
      void conn.invoke('JoinClass', selectedId).catch(() => {});
    }

    api.get<ChatMessageDto[]>(`/chat/classes/${selectedId}/messages?limit=50`)
      .then((r) => { if (active) setMessages(r.data); })
      .catch((err) => { if (active) setError(getErrorMessage(err)); });

    return () => { active = false; };
  }, [selectedId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedId]);

  const activeRoom = rooms.find((r) => r.classId === selectedId) ?? null;

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom || !body.trim() || !activeRoom.canWriteNow) return;
    setSending(true);
    setError(null);
    const text = body.trim();
    try {
      const conn = connRef.current;
      if (conn && conn.state === 'Connected') {
        await conn.invoke('SendMessage', activeRoom.classId, text);
      } else {
        const res = await api.post<ChatMessageDto>(`/chat/classes/${activeRoom.classId}/messages`, { body: text });
        setMessages((prev) => (prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data]));
      }
      setBody('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function handleDelete(messageId: string) {
    try {
      await api.delete(`/chat/messages/${messageId}`);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, isDeleted: true, body: '' } : m)));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openSettings() {
    if (!activeRoom) return;
    setAnnouncementOnly(activeRoom.settings.announcementOnly);
    setQuietStart(activeRoom.settings.quietHoursStart ?? '');
    setQuietEnd(activeRoom.settings.quietHoursEnd ?? '');
    setSettingsOpen(true);
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom) return;
    setSavingSettings(true);
    setError(null);
    try {
      const res = await api.put<ChatSettingsDto>(`/chat/classes/${activeRoom.classId}/settings`, {
        announcementOnly,
        quietHoursStart: quietStart.trim() || null,
        quietHoursEnd: quietEnd.trim() || null,
      });
      setRooms((prev) =>
        prev.map((r) => (r.classId === activeRoom.classId ? { ...r, settings: res.data } : r)),
      );
      setSettingsOpen(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingSettings(false);
    }
  }

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <PageHeader title="Sınıf Sohbetleri" subtitle="Canlı sınıf içi iletişim ve duyurular" />
      {error && <Alert>{error}</Alert>}

      {rooms.length === 0 ? (
        <EmptyState title="Sohbet odası bulunamadı" icon={<MessageSquare className="h-8 w-8" />} />
      ) : (
        <div className="grid h-[calc(100vh-13rem)] min-h-[460px] grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="flex flex-col overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Sınıflar ({rooms.length})
            </div>
            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
              {rooms.map((r) => (
                <button
                  key={r.classId}
                  type="button"
                  onClick={() => setSelectedId(r.classId)}
                  className={`w-full px-4 py-3 text-left transition-colors ${
                    r.classId === selectedId ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">{r.className}</span>
                    {r.lastMessageAtUtc && (
                      <span className="shrink-0 text-[11px] text-slate-400">{formatTime(r.lastMessageAtUtc)}</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {r.lastMessagePreview ?? 'Henüz mesaj yok'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {r.settings.announcementOnly && <Badge tone="amber">Duyuru</Badge>}
                    {r.settings.quietHoursStart && r.settings.quietHoursEnd && (
                      <Badge tone="slate">Sessiz {r.settings.quietHoursStart}-{r.settings.quietHoursEnd} UTC</Badge>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </Card>

          <Card className="flex flex-col overflow-hidden lg:col-span-2">
            {activeRoom ? (
              <>
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">{activeRoom.className}</h2>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                      {activeRoom.settings.announcementOnly && (
                        <span className="inline-flex items-center gap-1 text-amber-700"><Lock className="h-3 w-3" /> Sadece duyuru</span>
                      )}
                      {activeRoom.settings.quietHoursStart && (
                        <span className="inline-flex items-center gap-1"><Moon className="h-3 w-3" /> {activeRoom.settings.quietHoursStart}-{activeRoom.settings.quietHoursEnd} UTC</span>
                      )}
                    </div>
                  </div>
                  {isStaff && (
                    <Button size="sm" variant="secondary" onClick={openSettings}>
                      <Settings className="h-4 w-4" /> Ayarlar
                    </Button>
                  )}
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-4">
                  {messages.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-400">İlk mesajı gönderin.</p>
                  ) : (
                    messages.map((m) => {
                      const mine = m.senderId === user?.id;
                      const roleLabel = ROLE_LABELS[m.senderRole as Role] ?? m.senderRole;
                      return (
                        <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                          <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-2xs ${
                            m.isDeleted
                              ? 'border border-slate-200 bg-slate-100 italic text-slate-400'
                              : mine
                                ? 'bg-indigo-600 text-white'
                                : 'border border-slate-200 bg-white text-slate-800'
                          }`}>
                            {!mine && !m.isDeleted && (
                              <p className="mb-0.5 text-[11px] font-semibold text-indigo-700">
                                {m.senderName} · <span className="font-normal text-slate-400">{roleLabel}</span>
                              </p>
                            )}
                            <p className="whitespace-pre-wrap break-words">
                              {m.isDeleted ? 'Bu mesaj silindi.' : m.body}
                            </p>
                            <div className={`mt-1 flex items-center justify-end gap-2 text-[10px] ${mine && !m.isDeleted ? 'text-indigo-200' : 'text-slate-400'}`}>
                              <span>{formatTime(m.sentAtUtc)}</span>
                              {isStaff && !m.isDeleted && (
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(m.id)}
                                  title="Mesajı sil"
                                  className="hover:text-rose-500"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={endRef} />
                </div>

                <div className="border-t border-slate-100 bg-white p-3">
                  {!activeRoom.canWriteNow ? (
                    <div className="flex items-center justify-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                      <Lock className="h-4 w-4" />
                      {activeRoom.settings.announcementOnly
                        ? 'Bu sohbet yalnızca duyuru modunda; sadece öğretmen ve müdür yazabilir.'
                        : 'Sessiz saatlerde mesaj gönderemezsiniz.'}
                    </div>
                  ) : (
                    <form onSubmit={handleSend} className="flex gap-2">
                      <input
                        className={inputClass}
                        placeholder="Mesajınızı yazın..."
                        maxLength={2000}
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                      />
                      <Button type="submit" loading={sending} disabled={!body.trim()}>
                        <Send className="h-4 w-4" /> Gönder
                      </Button>
                    </form>
                  )}
                </div>
              </>
            ) : null}
          </Card>
        </div>
      )}

      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Sohbet Ayarları">
        <form onSubmit={saveSettings} className="space-y-4">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={announcementOnly} onChange={(e) => setAnnouncementOnly(e.target.checked)} />
            Sadece duyuru modu (öğrenci ve veliler yazamaz)
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Sessiz Saat Başlangıç (UTC)</label>
              <input type="time" className={inputClass} value={quietStart} onChange={(e) => setQuietStart(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Sessiz Saat Bitiş (UTC)</label>
              <input type="time" className={inputClass} value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} />
            </div>
          </div>
          <p className="text-[11px] text-slate-400">Sessiz saatleri kapatmak için her iki alanı boş bırakın.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSettingsOpen(false)}>İptal</Button>
            <Button type="submit" loading={savingSettings}>Kaydet</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
