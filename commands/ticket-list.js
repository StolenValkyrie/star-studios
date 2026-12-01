const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { box, msg, ts } = require('../utils/components');
const { db } = require('../utils/db');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ticket-list')
    .setDescription('List past tickets')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addUserOption((o) => o.setName('user').setDescription('Only tickets opened by this user'))
    .addStringOption((o) =>
      o.setName('status').setDescription('Filter by status').addChoices(
        { name: 'Open', value: 'open' }, { name: 'Closed', value: 'closed' })),

  async execute(i) {
    const user = i.options.getUser('user');
    const status = i.options.getString('status');
    const list = Object.values(db.tickets)
      .filter((t) => (!user || t.userId === user.id) && (!status || t.status === status))
      .sort((a, b) => b.id - a.id);

    if (!list.length) return i.reply(msg(box({ lines: ['No tickets match that filter.'] }), true));

    const shown = list.slice(0, 15).map((t) =>
      `**#${t.id}** • ${t.status} • <@${t.userId}> • ${ts(t.openedAt)}` +
      (t.status === 'closed' ? ` • ${t.messageCount} msgs` : ` • <#${t.channelId}>`));
    await i.reply(msg(box({
      lines: [
        `## Tickets${user ? ` from ${user.username}` : ''}${status ? ` (${status})` : ''}`,
        shown.join('\n') + (list.length > 15 ? `\n\n*Showing 15 of ${list.length}. Use \`/ticket-lookup\` for the full transcript.*` : ''),
      ],
    }), true));
  },
};  