const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { box, msg } = require('../utils/components');
const { db } = require('../utils/db');
const { ticketSummary, loadTranscript } = require('../utils/tickets');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ticket-lookup')
    .setDescription('Pull up a ticket and its transcript')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((o) => o.setName('number').setDescription('Ticket number').setRequired(true).setMinValue(1)),

  async execute(i) {
    const t = db.tickets[i.options.getInteger('number')];
    if (!t) return i.reply(msg(box({ lines: ['No ticket found with that number.'] }), true));

    const transcript = loadTranscript(t);
    await i.reply({
      ...msg(box({
        lines: [ticketSummary(t) + (transcript ? '' : '\n\n*No transcript saved yet (ticket still open).*')],
        files: transcript ? [transcript.name] : [],
      }), true),
      files: transcript ? [transcript.file] : [],
    });
  },
};