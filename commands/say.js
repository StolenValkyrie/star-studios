const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { box, msg } = require('../utils/components');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('say')
    .setDescription('Make the bot send a plain message')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((o) => o.setName('message').setDescription('What to say').setRequired(true))
    .addChannelOption((o) =>
      o.setName('channel').setDescription('Where to send it (default: here)').addChannelTypes(ChannelType.GuildText)),

  async execute(i) {
    // /say is the only plain (non Components V2) message. Its confirmation is a container with no footer.
    const target = i.options.getChannel('channel') || i.channel;
    await target.send({ content: i.options.getString('message'), allowedMentions: { parse: [] } });
    return i.reply(msg(box({ lines: [`Sent in ${target}.`], footer: false }), true));
  },
};