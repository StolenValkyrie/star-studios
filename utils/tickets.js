const fs = require('fs');

const {
  ChannelType,
  PermissionFlagsBits,
  AttachmentBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
} = require('discord.js');

const { CH, STAFF_ROLE_ID, TICKET_CATEGORY_ID } = require('./config');
const { EPH, box, msg, edit, btn, row, ts, sleep } = require('./components');
const { db, saveDb, transcriptFile } = require('./db');

const isStaff = (member) =>
  (STAFF_ROLE_ID && member.roles.cache.has(STAFF_ROLE_ID)) ||
  member.permissions.has(PermissionFlagsBits.ManageChannels);

const ticketByChannel = (channelId) =>
  Object.values(db.tickets).find(
    (t) => t.channelId === channelId && t.status === 'open'
  );

// Makes a username safe to use inside a Discord channel name
const nameSafe = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 30) || 'user';

const ticketControls = () => row(
  btn('ticket_claim', 'Claim', ButtonStyle.Success),
  btn('ticket_unclaim', 'Unclaim'),
  btn('ticket_rename', 'Rename'),
  btn('ticket_close', 'Close', ButtonStyle.Danger),
);

async function logTicket(client, container, files = []) {
  const ch = await client.channels.fetch(CH.ticketLog);
  await ch.send({ ...msg(container), files });
}

/* ---------------- open ---------------- */

async function openTicket(i, type = 'support') {
  const existing = Object.values(db.tickets).find(
    (t) => t.userId === i.user.id && t.status === 'open'
  );

  if (existing) {
    return i.reply(
      msg(
        box({
          lines: [`You already have an open ticket: <#${existing.channelId}>`],
          footer: false,
        }),
        true
      )
    );
  }

  await i.deferReply({ flags: EPH });

  db.counter += 1;
  const id = db.counter;

  const isCareer = type === 'career';

  // How many tickets this user has opened (including this one): 1, 2, 3...
  const userTicketNumber =
    Object.values(db.tickets).filter((t) => t.userId === i.user.id).length + 1;

  const channelName = `${isCareer ? 'career' : 'ticket'}-${nameSafe(i.user.username)}-${userTicketNumber}`;

  const overwrites = [
    {
      id: i.guild.id,
      deny: [PermissionFlagsBits.ViewChannel],
    },
    {
      id: i.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    },
    {
      id: i.client.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    },
  ];

  if (STAFF_ROLE_ID) {
    overwrites.push({
      id: STAFF_ROLE_ID,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    });
  }

  const channel = await i.guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: TICKET_CATEGORY_ID || null,
    topic: `${isCareer ? 'Career' : 'Support'} Ticket #${id} • opened by ${i.user.tag} (${i.user.id})`,
    permissionOverwrites: overwrites,
  });

  db.tickets[id] = {
    id,
    type,
    channelId: channel.id,
    userId: i.user.id,
    userTag: i.user.tag,
    name: channel.name, // the ticket's own name (claiming only changes the channel name, not this)
    status: 'open',
    openedAt: Date.now(),
    claimedBy: null,
    closedBy: null,
    closedAt: null,
    messageCount: 0,
  };

  saveDb();

  const welcomeText = isCareer
    ? `## Career Application #${id}\nHey ${i.user}, thanks for your interest in Star Studios! Please tell us about yourself and your career application. ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : 'Our staff'} will be with you soon.`
    : `## Ticket #${id}\nHey ${i.user}, thanks for reaching out! Tell us what you need and ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : 'our staff'} will be with you soon.`;

  await channel.send(
    msg(
      box({
        lines: [welcomeText],
        rows: [ticketControls()],
      }),
      false,
      {
        allowedMentions: {
          users: [i.user.id],
          roles: STAFF_ROLE_ID ? [STAFF_ROLE_ID] : [],
        },
      }
    )
  );

  await logTicket(
    i.client,
    box({
      lines: [
        `## ${isCareer ? 'Career Ticket Opened' : 'Ticket Opened'}\n` +
        `**Ticket:** #${id} (${channel})\n` +
        `**Type:** ${isCareer ? 'Career' : 'Support'}\n` +
        `**Opened by:** ${i.user} (\`${i.user.id}\`)\n` +
        `**When:** ${ts(Date.now())}`,
      ],
    })
  ).catch((e) => console.error('Ticket log failed:', e.message));

  await i.editReply(
    edit(
      box({
        lines: [`Your ${isCareer ? 'career ' : ''}ticket has been created: ${channel}`],
      })
    )
  );
}

/* ---------------- claim / unclaim ---------------- */

async function claimTicket(i, claim) {
  const t = ticketByChannel(i.channelId);

  if (!t) {
    return i.reply(
      msg(box({ lines: ['This is not an open ticket.'], footer: false }), true)
    );
  }

  if (!isStaff(i.member)) {
    return i.reply(
      msg(box({ lines: ['Only staff can do that.'], footer: false }), true)
    );
  }

  if (claim) {
    if (t.claimedBy) {
      return i.reply(
        msg(box({ lines: [`Already claimed by <@${t.claimedBy}>.`], footer: false }), true)
      );
    }

    t.claimedBy = i.user.id;
  } else {
    if (
      t.claimedBy !== i.user.id &&
      !i.member.permissions.has(PermissionFlagsBits.Administrator)
    ) {
      return i.reply(
        msg(box({ lines: ['You can only unclaim tickets you claimed.'], footer: false }), true)
      );
    }

    t.claimedBy = null;
  }

  saveDb();

  await i.reply(
    msg(
      box({
        lines: [
          claim
            ? `Ticket claimed by ${i.user}.`
            : `Ticket unclaimed by ${i.user}.`,
        ],
        footer: false,
      })
    )
  );

  // Claimed -> "<claimer>-handling", unclaimed -> back to the ticket's own name.
  // Done after replying because Discord rate-limits channel renames.
  const newName = claim ? `${nameSafe(i.user.username)}-handling` : t.name;

  if (i.channel.name !== newName) {
    try {
      await i.channel.setName(newName);
    } catch (e) {
      console.error('Ticket claim rename failed:', e.message);
    }
  }
}

/* ---------------- rename ---------------- */

function showRenameModal(i) {
  if (!isStaff(i.member)) {
    return i.reply(
      msg(box({ lines: ['Only staff can do that.'], footer: false }), true)
    );
  }

  return i.showModal(
    new ModalBuilder()
      .setCustomId('ticket_rename_modal')
      .setTitle('Rename ticket')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('new_name')
            .setLabel('New channel name')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(90)
            .setRequired(true)
        )
      )
  );
}

async function renameTicket(i) {
  const t = ticketByChannel(i.channelId);

  if (!t) {
    return i.reply(
      msg(box({ lines: ['This is not an open ticket.'], footer: false }), true)
    );
  }

  const name = i.fields
    .getTextInputValue('new_name')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);

  if (!name) {
    return i.reply(
      msg(box({ lines: ['That is not a valid name.'], footer: false }), true)
    );
  }

  await i.channel.setName(name);

  t.name = name;
  saveDb();

  await i.reply(
    msg(box({ lines: [`Ticket renamed to **${name}** by ${i.user}.`], footer: false }))
  );
}

/* ---------------- transcripts + close ---------------- */

async function fetchAllMessages(channel) {
  const all = [];
  let before;

  while (all.length < 5000) {
    const batch = await channel.messages.fetch({ limit: 100, before });

    if (!batch.size) break;

    all.push(...batch.values());
    before = batch.last().id;

    if (batch.size < 100) break;
  }

  return all.reverse();
}

function transcriptText(t, entries) {
  const head =
    `Transcript for ticket #${t.id} (${t.name})\n` +
    `Opened by ${t.userTag} (${t.userId}) at ${new Date(t.openedAt).toISOString()}\n` +
    `${'-'.repeat(60)}\n`;

  const body = entries
    .map(
      (m) =>
        `[${new Date(m.at).toISOString().replace('T', ' ').slice(0, 19)}] ${m.author} (${m.authorId}): ${m.content}` +
        (m.attachments.length
          ? `\n    attachments: ${m.attachments.join(', ')}`
          : '')
    )
    .join('\n');

  return head + (body || '(no messages)');
}

async function closeTicket(i) {
  const t = ticketByChannel(i.channelId);

  if (!t) {
    return i.reply(
      msg(box({ lines: ['This is not an open ticket.'], footer: false }), true)
    );
  }

  if (!isStaff(i.member) && i.user.id !== t.userId) {
    return i.reply(
      msg(box({ lines: ['Only staff or the ticket owner can close this.'], footer: false }), true)
    );
  }

  await i.reply(
    msg(
      box({
        lines: [`Ticket closed by ${i.user}. This channel will be deleted in a few seconds.`],
        footer: false,
      })
    )
  );

  const messages = await fetchAllMessages(i.channel);

  const entries = messages
    .filter((m) => m.content || m.attachments.size)
    .map((m) => ({
      at: m.createdTimestamp,
      author: m.author.tag,
      authorId: m.author.id,
      content: m.content,
      attachments: [...m.attachments.values()].map((a) => a.url),
    }));

  fs.writeFileSync(transcriptFile(t.id), JSON.stringify(entries));

  t.status = 'closed';
  t.closedBy = i.user.id;
  t.closedAt = Date.now();
  t.messageCount = entries.length;

  saveDb();

  const fileName = `ticket-${t.id}-transcript.txt`;

  const file = new AttachmentBuilder(
    Buffer.from(transcriptText(t, entries), 'utf8'),
    { name: fileName }
  );

  await logTicket(
    i.client,
    box({
      lines: [
        `## Ticket Closed\n` +
        `**Ticket:** #${t.id} (${t.name})\n` +
        `**Opened by:** <@${t.userId}> (\`${t.userId}\`)\n` +
        `**Claimed by:** ${t.claimedBy ? `<@${t.claimedBy}>` : 'Nobody'}\n` +
        `**Closed by:** ${i.user}\n` +
        `**Opened:** ${ts(t.openedAt)}\n` +
        `**Closed:** ${ts(t.closedAt)}\n` +
        `**Messages:** ${entries.length}`,
      ],
      files: [fileName],
    }),
    [file]
  ).catch((e) => console.error('Ticket close log failed:', e.message));

  await sleep(5000);

  await i.channel
    .delete(`Ticket #${t.id} closed by ${i.user.tag}`)
    .catch(() => {});
}

/* ---------------- lookup / list helpers ---------------- */

function ticketSummary(t) {
  return (
    `**Ticket #${t.id}** (${t.name})\n` +
    `**Status:** ${t.status}\n` +
    `**Type:** ${t.type || 'support'}\n` +
    `**Opened by:** <@${t.userId}> (\`${t.userId}\`)\n` +
    `**Claimed by:** ${t.claimedBy ? `<@${t.claimedBy}>` : 'Nobody'}\n` +
    `**Opened:** ${ts(t.openedAt)}\n` +
    (t.closedAt
      ? `**Closed:** ${ts(t.closedAt)} by <@${t.closedBy}>\n**Messages:** ${t.messageCount}`
      : '')
  );
}

function loadTranscript(t) {
  if (!fs.existsSync(transcriptFile(t.id))) return null;

  const entries = JSON.parse(
    fs.readFileSync(transcriptFile(t.id), 'utf8')
  );

  const name = `ticket-${t.id}-transcript.txt`;

  return {
    name,
    file: new AttachmentBuilder(
      Buffer.from(transcriptText(t, entries), 'utf8'),
      { name }
    ),
  };
}

module.exports = {
  openTicket,
  claimTicket,
  showRenameModal,
  renameTicket,
  closeTicket,
  ticketSummary,
  loadTranscript,
};