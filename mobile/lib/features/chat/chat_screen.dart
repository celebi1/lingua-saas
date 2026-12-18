import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:signalr_netcore/signalr_client.dart';

import '../../core/api_client.dart';
import '../../core/auth_provider.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';

class ChatRoomsScreen extends ConsumerStatefulWidget {
  const ChatRoomsScreen({super.key});

  @override
  ConsumerState<ChatRoomsScreen> createState() => _ChatRoomsScreenState();
}

class _ChatRoomsScreenState extends ConsumerState<ChatRoomsScreen> {
  List<ChatRoomModel> _rooms = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(dioProvider).get('/chat/rooms');
      if (!mounted) return;
      setState(() {
        _rooms = (res.data as List)
            .map((e) => ChatRoomModel.fromJson(e as Map<String, dynamic>))
            .toList();
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = extractError(e);
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Sohbet'),
        actions: const [AppBarActions()],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorView(message: _error!, onRetry: _load)
              : _rooms.isEmpty
                  ? const EmptyView(
                      icon: Icons.chat_bubble_outline_rounded,
                      title: 'Henüz sohbet odası yok',
                    )
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.all(16),
                        itemCount: _rooms.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 10),
                        itemBuilder: (_, i) {
                          final r = _rooms[i];
                          return Card(
                            child: ListTile(
                              leading: CircleAvatar(
                                backgroundColor: cs.primaryContainer,
                                child: Icon(
                                  r.settings.announcementOnly
                                      ? Icons.campaign_rounded
                                      : Icons.groups_rounded,
                                  color: cs.onPrimaryContainer,
                                ),
                              ),
                              title: Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      r.className,
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w600),
                                    ),
                                  ),
                                  if (r.lastMessageAtUtc != null)
                                    Text(
                                      fmtTime(r.lastMessageAtUtc),
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: cs.onSurfaceVariant,
                                      ),
                                    ),
                                ],
                              ),
                              subtitle: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    r.lastMessagePreview ?? 'Henüz mesaj yok',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  if (r.settings.announcementOnly ||
                                      r.settings.hasQuietHours) ...[
                                    const SizedBox(height: 4),
                                    Wrap(
                                      spacing: 6,
                                      children: [
                                        if (r.settings.announcementOnly)
                                          const Chip(
                                            label: Text('Duyuru',
                                                style: TextStyle(fontSize: 11)),
                                            visualDensity:
                                                VisualDensity.compact,
                                            padding: EdgeInsets.zero,
                                          ),
                                        if (r.settings.hasQuietHours)
                                          Chip(
                                            label: Text(
                                              'Sessiz ${r.settings.quietHoursStart}-${r.settings.quietHoursEnd}',
                                              style:
                                                  const TextStyle(fontSize: 11),
                                            ),
                                            visualDensity:
                                                VisualDensity.compact,
                                            padding: EdgeInsets.zero,
                                          ),
                                      ],
                                    ),
                                  ],
                                ],
                              ),
                              onTap: () async {
                                await Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => ChatRoomScreen(room: r),
                                  ),
                                );
                                _load();
                              },
                            ),
                          );
                        },
                      ),
                    ),
    );
  }
}

class ChatRoomScreen extends ConsumerStatefulWidget {
  final ChatRoomModel room;

  const ChatRoomScreen({super.key, required this.room});

  @override
  ConsumerState<ChatRoomScreen> createState() => _ChatRoomScreenState();
}

class _ChatRoomScreenState extends ConsumerState<ChatRoomScreen> {
  final _msgCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();

  List<ChatMessageModel> _messages = [];
  late ChatSettingsModel _settings;
  late bool _canWriteNow;
  bool _loading = true;
  bool _sending = false;
  HubConnection? _hub;

  @override
  void initState() {
    super.initState();
    _settings = widget.room.settings;
    _canWriteNow = widget.room.canWriteNow;
    _loadMessages();
    _connectHub();
  }

  @override
  void dispose() {
    _disconnectHub();
    _msgCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
        );
      }
    });
  }

  Future<void> _loadMessages() async {
    try {
      final res = await ref.read(dioProvider).get(
        '/chat/classes/${widget.room.classId}/messages',
        queryParameters: {'limit': 50},
      );
      if (!mounted) return;
      setState(() {
        _messages = (res.data as List)
            .map((e) => ChatMessageModel.fromJson(e as Map<String, dynamic>))
            .toList();
        _loading = false;
      });
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  Future<void> _connectHub() async {
    try {
      final storage = ref.read(tokenStorageProvider);
      final token = await storage.readAccess();
      final hub = HubConnectionBuilder()
          .withUrl(
            '$apiBaseUrl/hubs/class-chat',
            options: HttpConnectionOptions(
              accessTokenFactory: () async => token ?? '',
            ),
          )
          .withAutomaticReconnect()
          .build();

      hub.on('ReceiveMessage', (args) {
        if (!mounted || args == null || args.isEmpty) return;
        final raw = args.first;
        if (raw is Map) {
          final msg = ChatMessageModel.fromJson(
            Map<String, dynamic>.from(raw),
          );
          if (msg.classId != widget.room.classId) return;
          if (_messages.any((m) => m.id == msg.id)) return;
          setState(() => _messages = [..._messages, msg]);
          _scrollToBottom();
        }
      });

      hub.on('MessageDeleted', (args) {
        if (!mounted || args == null || args.isEmpty) return;
        final raw = args.first;
        if (raw is Map) {
          final id = raw['messageId']?.toString();
          if (id == null) return;
          setState(() {
            _messages = _messages
                .map((m) => m.id == id ? m.copyAsDeleted() : m)
                .toList();
          });
        }
      });

      hub.on('SettingsChanged', (args) {
        if (!mounted || args == null || args.isEmpty) return;
        final raw = args.first;
        if (raw is Map) {
          final next =
              ChatSettingsModel.fromJson(Map<String, dynamic>.from(raw));
          final isStaff = ref.read(authProvider).user?.isStaff ?? false;
          setState(() {
            _settings = next;
            _canWriteNow = isStaff || !next.announcementOnly;
          });
        }
      });

      hub.onreconnected(({connectionId}) async {
        try {
          await hub.invoke('JoinClass', args: <Object>[widget.room.classId]);
        } catch (_) {}
      });

      await hub.start();
      await hub.invoke('JoinClass', args: <Object>[widget.room.classId]);
      _hub = hub;
    } catch (_) {
      // REST fallback remains functional.
    }
  }

  Future<void> _disconnectHub() async {
    final hub = _hub;
    _hub = null;
    if (hub == null) return;
    try {
      await hub.invoke('LeaveClass', args: <Object>[widget.room.classId]);
    } catch (_) {}
    try {
      await hub.stop();
    } catch (_) {}
  }

  Future<void> _send() async {
    final body = _msgCtrl.text.trim();
    if (body.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      if (_hub?.state == HubConnectionState.Connected) {
        await _hub!.invoke(
          'SendMessage',
          args: <Object>[widget.room.classId, body],
        );
      } else {
        final res = await ref.read(dioProvider).post(
          '/chat/classes/${widget.room.classId}/messages',
          data: {'body': body},
        );
        final msg =
            ChatMessageModel.fromJson(res.data as Map<String, dynamic>);
        if (mounted && !_messages.any((m) => m.id == msg.id)) {
          setState(() => _messages = [..._messages, msg]);
          _scrollToBottom();
        }
      }
      _msgCtrl.clear();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _toggleAnnouncement() async {
    try {
      final res = await ref.read(dioProvider).put(
        '/chat/classes/${widget.room.classId}/settings',
        data: {
          'announcementOnly': !_settings.announcementOnly,
          'quietHoursStart': _settings.quietHoursStart,
          'quietHoursEnd': _settings.quietHoursEnd,
        },
      );
      if (!mounted) return;
      setState(() {
        _settings =
            ChatSettingsModel.fromJson(res.data as Map<String, dynamic>);
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  Future<void> _deleteMessage(ChatMessageModel msg) async {
    try {
      await ref.read(dioProvider).delete('/chat/messages/${msg.id}');
      if (!mounted) return;
      setState(() {
        _messages = _messages
            .map((m) => m.id == msg.id ? m.copyAsDeleted() : m)
            .toList();
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;
    final isStaff = user?.isStaff ?? false;
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.room.className),
        actions: [
          if (isStaff)
            IconButton(
              tooltip: _settings.announcementOnly
                  ? 'Duyuru modunu kapat'
                  : 'Duyuru modunu aç',
              icon: Icon(
                _settings.announcementOnly
                    ? Icons.campaign_rounded
                    : Icons.campaign_outlined,
                color: _settings.announcementOnly ? cs.primary : null,
              ),
              onPressed: _toggleAnnouncement,
            ),
        ],
      ),
      body: Column(
        children: [
          if (!_canWriteNow && !isStaff)
            Container(
              width: double.infinity,
              color: cs.secondaryContainer,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: Text(
                _settings.announcementOnly
                    ? 'Bu sohbet yalnızca duyuru modunda; sadece öğretmen ve müdür yazabilir.'
                    : 'Sessiz saatlerde mesaj gönderemezsiniz.',
                style: TextStyle(color: cs.onSecondaryContainer, fontSize: 13),
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _messages.isEmpty
                    ? const EmptyView(
                        icon: Icons.chat_outlined,
                        title: 'Henüz mesaj yok',
                      )
                    : ListView.builder(
                        controller: _scrollCtrl,
                        padding: const EdgeInsets.all(16),
                        itemCount: _messages.length,
                        itemBuilder: (_, i) {
                          final m = _messages[i];
                          final isMe = m.senderId == user?.id;
                          return Align(
                            alignment: isMe
                                ? Alignment.centerRight
                                : Alignment.centerLeft,
                            child: GestureDetector(
                              onLongPress: (isStaff && !m.isDeleted)
                                  ? () async {
                                      final ok = await showDialog<bool>(
                                        context: context,
                                        builder: (ctx) => AlertDialog(
                                          title: const Text('Mesajı Sil'),
                                          content: const Text(
                                              'Bu mesajı silmek istiyor musunuz?'),
                                          actions: [
                                            TextButton(
                                              onPressed: () =>
                                                  Navigator.pop(ctx, false),
                                              child: const Text('Vazgeç'),
                                            ),
                                            FilledButton(
                                              onPressed: () =>
                                                  Navigator.pop(ctx, true),
                                              child: const Text('Sil'),
                                            ),
                                          ],
                                        ),
                                      );
                                      if (ok == true) _deleteMessage(m);
                                    }
                                  : null,
                              child: Container(
                                constraints:
                                    const BoxConstraints(maxWidth: 300),
                                margin: const EdgeInsets.only(bottom: 10),
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 14, vertical: 10),
                                decoration: BoxDecoration(
                                  color: m.isDeleted
                                      ? cs.surfaceContainerHighest
                                      : isMe
                                          ? cs.primaryContainer
                                          : cs.surfaceContainerHigh,
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    if (!isMe)
                                      Padding(
                                        padding:
                                            const EdgeInsets.only(bottom: 2),
                                        child: Text(
                                          '${m.senderName} • ${roleLabel(m.senderRole)}',
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w600,
                                            color: cs.primary,
                                          ),
                                        ),
                                      ),
                                    Text(
                                      m.isDeleted ? 'Bu mesaj silindi.' : m.body,
                                      style: TextStyle(
                                        fontStyle: m.isDeleted
                                            ? FontStyle.italic
                                            : FontStyle.normal,
                                        color: m.isDeleted
                                            ? cs.onSurfaceVariant
                                            : null,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Align(
                                      alignment: Alignment.bottomRight,
                                      child: Text(
                                        fmtTime(m.sentAtUtc),
                                        style: TextStyle(
                                          fontSize: 10,
                                          color: cs.onSurfaceVariant,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      ),
          ),
          if (_canWriteNow || isStaff)
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _msgCtrl,
                        textInputAction: TextInputAction.send,
                        onSubmitted: (_) => _send(),
                        decoration: const InputDecoration(
                          hintText: 'Mesaj yazın...',
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton.filled(
                      onPressed: _sending ? null : _send,
                      icon: const Icon(Icons.send_rounded),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
