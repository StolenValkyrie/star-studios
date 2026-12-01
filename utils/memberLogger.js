
const {
  AuditLogEvent,
} = require('discord.js');

const { box, section, msg } = require('./components');

const MEMBER_LOG_CHANNEL_ID = '1576944583768670218';

// Tracks invite usage so the logger can identify how members joined.
const inviteCache = new Map();

async function sendLog(client, lines, sections = []) {
  try {
    const channel = await client.channels.fetch(MEMBER_LOG_CHANNEL_ID);

    if (!channel || !channel.isTextBased() || !channel.send) {
      console.error('Member logger: Log channel not found or inaccessible.');
      return;
    }

    // box() automatically places the configured FOOTER image last.
    const container = box({
      lines,
      sections,
      footer: true,
    });

    await channel.send(msg(container));
  } catch (error) {
    console.error('Member logger failed:', error.message);
  }
}

function timestamp(date) {
  if (!date) return 'Unknown';

  return `<t:${Math.floor(new Date(date).getTime() / 1000)}:F>`;
}

function relativeTimestamp(date) {
  if (!date) return 'Unknown';

  return `<t:${Math.floor(new Date(date).getTime() / 1000)}:R>`;
}

function safe(value) {
  return String(value || 'None').slice(0, 1000);
}

function userInformation(user, member = null) {
  return [
    `**Username:** ${user.username}`,
    `**Display name:** ${user.globalName || 'None'}`,
    `**User ID:** \`${user.id}\``,
    `**Bot account:** ${user.bot ? 'Yes' : 'No'}`,
    `**Account created:** ${timestamp(user.createdTimestamp)}`,
    `**Account age:** ${relativeTimestamp(user.createdTimestamp)}`,
    `**Avatar:** [View avatar](${user.displayAvatarURL({ size: 1024 })})`,
    ...(member ? [
      `**Server nickname:** ${member.nickname || 'None'}`,
      `**Server joined:** ${timestamp(member.joinedTimestamp)}`,
      `**Member mention:** <@${member.id}>`,
      `**Roles:** ${member.roles.cache
        .filter(role => role.id !== member.guild.id)
        .map(role => `<@&${role.id}>`)
        .join(', ').slice(0, 900) || 'No roles'}`,
    ] : []),
  ].join('\n');
}

// Find the latest relevant audit-log entry.
async function getAuditEntry(guild, type, targetId) {
  try {
    const logs = await guild.fetchAuditLogs({
      type,
      limit: 8,
    });

    return logs.entries.find(entry =>
      entry.target?.id === targetId &&
      Date.now() - entry.createdTimestamp < 15000
    ) || null;
  } catch (error) {
    console.error('Could not read audit logs:', error.message);
    return null;
  }
}

// Invite tracking
async function refreshInvites(guild) {
  try {
    const invites = await guild.invites.fetch();

    inviteCache.set(
      guild.id,
      new Map(invites.map(invite => [
        invite.code,
        {
          uses: invite.uses || 0,
          inviter: invite.inviter?.tag || 'Unknown',
          inviterId: invite.inviter?.id || null,
          channel: invite.channel?.name || 'Unknown',
        },
      ]))
    );
  } catch (error) {
    console.error(
      `Invite tracking unavailable in ${guild.name}:`,
      error.message
    );
  }
}

async function findUsedInvite(member) {
  const guild = member.guild;
  const previous = inviteCache.get(guild.id);

  if (!previous) {
    await refreshInvites(guild);
    return null;
  }

  try {
    const currentInvites = await guild.invites.fetch();
    let usedInvite = null;

    for (const invite of currentInvites.values()) {
      const oldInvite = previous.get(invite.code);
      const oldUses = oldInvite?.uses || 0;
      const newUses = invite.uses || 0;

      if (newUses > oldUses) {
        usedInvite = {
          code: invite.code,
          inviter: invite.inviter?.tag || 'Unknown',
          inviterId: invite.inviter?.id || null,
          channel: invite.channel?.name || 'Unknown',
        };
        break;
      }
    }

    await refreshInvites(guild);
    return usedInvite;
  } catch (error) {
    console.error('Could not identify used invite:', error.message);
    return null;
  }
}

// MEMBER JOIN
async function onMemberAdd(member) {
  const user = member.user;
  const invite = await findUsedInvite(member);

  const inviteInformation = invite
    ? [
        `**Invite code:** \`${invite.code}\``,
        `**Invited by:** ${invite.inviterId ? `<@${invite.inviterId}>` : invite.inviter}`,
        `**Invite channel:** ${invite.channel}`,
      ].join('\n')
    : 'Invite unavailable or not tracked.';

  await sendLog(member.client, [
    '# Member Joined',
    `**${user.username}** joined **${member.guild.name}**.`,
    '## Account Information',
    userInformation(user, member),
    '## Join Information',
    `**Joined server:** ${timestamp(member.joinedTimestamp)}`,
    `**Joined:** ${relativeTimestamp(member.joinedTimestamp)}`,
    inviteInformation,
  ], [
    section(
      `**Member:** ${user}\n**User ID:** \`${user.id}\``,
      user.displayAvatarURL({ size: 256 })
    ),
  ]);
}

// MEMBER LEAVE / KICK / BAN
async function onMemberRemove(member) {
  const user = member.user;

  const kickEntry = await getAuditEntry(
    member.guild,
    AuditLogEvent.MemberKick,
    member.id
  );

  const banEntry = await getAuditEntry(
    member.guild,
    AuditLogEvent.MemberBanAdd,
    member.id
  );

  let departureType = 'Left voluntarily';
  let moderator = 'Not available';
  let reason = 'No reason provided';

  if (banEntry) {
    departureType = 'Banned';
    moderator = banEntry.executor
      ? `${banEntry.executor.tag} (${banEntry.executor.id})`
      : 'Unknown';
    reason = banEntry.reason || reason;
  } else if (kickEntry) {
    departureType = 'Kicked';
    moderator = kickEntry.executor
      ? `${kickEntry.executor.tag} (${kickEntry.executor.id})`
      : 'Unknown';
    reason = kickEntry.reason || reason;
  }

  const title =
    departureType === 'Banned' ? 'Member Banned' :
    departureType === 'Kicked' ? 'Member Kicked' :
    'Member Left';

  await sendLog(member.client, [
    `# ${title}`,
    `**${user.username}** ${departureType.toLowerCase()} **${member.guild.name}**.`,
    '## Account Information',
    userInformation(user, member),
    '## Departure Information',
    `**Departure type:** ${departureType}`,
    `**Moderator:** ${moderator}`,
    `**Reason:** ${safe(reason)}`,
    `**Joined server:** ${timestamp(member.joinedTimestamp)}`,
    `**Left server:** ${timestamp(Date.now())}`,
  ], [
    section(
      `**Member:** ${user}\n**User ID:** \`${user.id}\``,
      user.displayAvatarURL({ size: 256 })
    ),
  ]);
}

// MEMBER UPDATE
async function onMemberUpdate(oldMember, newMember) {
  const changes = [];

  // Nickname changes
  if (oldMember.nickname !== newMember.nickname) {
    changes.push(
      `### Nickname Changed\n**Before:** ${safe(oldMember.nickname)}\n**After:** ${safe(newMember.nickname)}`
    );
  }

  // Role changes
  const addedRoles = newMember.roles.cache
    .filter(role => !oldMember.roles.cache.has(role.id))
    .map(role => `<@&${role.id}>`);

  const removedRoles = oldMember.roles.cache
    .filter(role => !newMember.roles.cache.has(role.id))
    .map(role => `<@&${role.id}>`);

  if (addedRoles.length) {
    changes.push(
      `### Roles Added\n${addedRoles.join(', ').slice(0, 900)}`
    );
  }

  if (removedRoles.length) {
    changes.push(
      `### Roles Removed\n${removedRoles.join(', ').slice(0, 900)}`
    );
  }

  // Timeout changes
  const oldTimeout = oldMember.communicationDisabledUntilTimestamp;
  const newTimeout = newMember.communicationDisabledUntilTimestamp;

  if (oldTimeout !== newTimeout) {
    if (newTimeout && newTimeout > Date.now()) {
      changes.push(
        `### Timeout Applied / Updated\n**Expires:** ${timestamp(newTimeout)}\n**Time remaining:** ${relativeTimestamp(newTimeout)}`
      );
    } else {
      changes.push(
        '### Timeout Removed\nThe member is no longer timed out.'
      );
    }
  }

  if (!changes.length) return;

  // Find moderator information where available.
  const auditType =
    oldTimeout !== newTimeout
      ? AuditLogEvent.MemberUpdate
      : AuditLogEvent.MemberRoleUpdate;

  const auditEntry = await getAuditEntry(
    newMember.guild,
    auditType,
    newMember.id
  );

  const moderator = auditEntry?.executor
    ? `${auditEntry.executor.tag} (${auditEntry.executor.id})`
    : 'Not available';

  const reason = auditEntry?.reason || 'No reason provided';

  await sendLog(newMember.client, [
    '# Member Updated',
    `Changes detected for **${newMember.user.username}**.`,
    '## Account Information',
    userInformation(newMember.user, newMember),
    '## Changes',
    ...changes,
    '## Moderation Information',
    `**Moderator:** ${moderator}`,
    `**Reason:** ${safe(reason)}`,
  ], [
    section(
      `**Member:** ${newMember.user}\n**User ID:** \`${newMember.id}\``,
      newMember.user.displayAvatarURL({ size: 256 })
    ),
  ]);
}

// BAN
async function onGuildBanAdd(ban) {
  const entry = await getAuditEntry(
    ban.guild,
    AuditLogEvent.MemberBanAdd,
    ban.user.id
  );

  await sendLog(ban.client, [
    '# Member Banned',
    `**${ban.user.username}** was banned from **${ban.guild.name}**.`,
    '## Account Information',
    userInformation(ban.user),
    '## Ban Information',
    `**Moderator:** ${entry?.executor ? `${entry.executor.tag} (${entry.executor.id})` : 'Not available'}`,
    `**Reason:** ${safe(entry?.reason)}`,
    `**Ban time:** ${timestamp(Date.now())}`,
  ], [
    section(
      `**Member:** ${ban.user}\n**User ID:** \`${ban.user.id}\``,
      ban.user.displayAvatarURL({ size: 256 })
    ),
  ]);
}

// UNBAN
async function onGuildBanRemove(ban) {
  await sendLog(ban.client, [
    '# Member Unbanned',
    `**${ban.user.username}** was unbanned from **${ban.guild.name}**.`,
    '## Account Information',
    userInformation(ban.user),
    '## Unban Information',
    `**Unbanned at:** ${timestamp(Date.now())}`,
  ], [
    section(
      `**Member:** ${ban.user}\n**User ID:** \`${ban.user.id}\``,
      ban.user.displayAvatarURL({ size: 256 })
    ),
  ]);
}

// REGISTER LOGGER
function registerMemberLogger(client) {
  client.on('guildMemberAdd', onMemberAdd);
  client.on('guildMemberRemove', onMemberRemove);
  client.on('guildMemberUpdate', onMemberUpdate);
  client.on('guildBanAdd', onGuildBanAdd);
  client.on('guildBanRemove', onGuildBanRemove);

  // Load invite snapshots after the bot is ready.
  client.once('clientReady', async () => {
    for (const guild of client.guilds.cache.values()) {
      await refreshInvites(guild);
    }
  });

  // Keep invite cache updated when invites are created or deleted.
  client.on('inviteCreate', invite => {
    refreshInvites(invite.guild);
  });

  client.on('inviteDelete', invite => {
    refreshInvites(invite.guild);
  });

  console.log('Components V2 member logger loaded.');
}

module.exports = {
  registerMemberLogger,
};
