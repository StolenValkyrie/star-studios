const { PermissionFlagsBits } = require('discord.js');
const { CH } = require('../utils/config');
const { box, msg } = require('../utils/components');
const { verifyPanel } = require('../utils/verify');

module.exports = {
  name: 'verifypanel',
  permissions: PermissionFlagsBits.Administrator,

  async execute(m) {
    const target = await m.client.channels.fetch(CH.verifyPanel);
    await target.send(msg(verifyPanel()));
    await m.reply(msg(box({ lines: [`Verification panel posted in ${target}.`] })));
  },
};