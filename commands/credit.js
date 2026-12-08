const fs = require('fs');
const path = require('path');

const {
  SlashCommandBuilder,
  ContainerBuilder,
} = require('discord.js');

const { FOOTER } = require('../utils/config');
const { text, divider, gallery, msg } = require('../utils/components');

// ───────────── CUSTOMIZE THESE ─────────────

// Only these two people can add or remove credits. Put their Discord user IDs here.
const CREDIT_MANAGER_IDS = [
  '1535613620669390944', // blackhacker009
  '1347447934597464089', // stolenvalkyrie
];

const MAX_AMOUNT = 1000000;

// ──────────────────────────────────────────

/* ---------------- storage (data/credits.json) ---------------- */

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'credits.json');

let credits = {};

try {
  if (fs.existsSync(DATA_FILE)) {
    credits = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  }
} catch (e) {
  // Keep the unreadable file as a backup instead of overwriting it
  console.error('[credits] could not read credits.json, starting empty:', e.message);
  try {
    fs.renameSync(DATA_FILE, `${DATA_FILE}.corrupt-${Date.now()}`);
  } catch { /* ignore */ }
  credits = {};
}

function saveCredits() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(credits));
  fs.renameSync(tmp, DATA_FILE);
}

const getBalance = (userId) => credits[userId] || 0;
const fmt = (n) => Number(n).toLocaleString('en-US');

/* ---------------- reply helpers ---------------- */

const NO_PINGS = { allowedMentions: { parse: [] } };

function withFooter(container) {
  if (FOOTER) {
    container.addSeparatorComponents(divider());
    container.addMediaGalleryComponents(gallery(FOOTER));
  }
  return container;
}

function errorReply(i, message) {
  const container = new ContainerBuilder().addTextDisplayComponents(text(message));
  return i.reply(msg(container, true));
}

/* ---------------- command ---------------- */

module.exports = {
  data: new SlashCommandBuilder()
    .setName('credit')
    .setDescription('Credit balances')
    .setDMPermission(false)
    .addSubcommand((s) =>
      s
        .setName('view')
        .setDescription('View a credit balance')
        .addUserOption((o) =>
          o.setName('user').setDescription('Whose balance to view (defaults to you)')
        )
    )
    .addSubcommand((s) =>
      s
        .setName('add')
        .setDescription('Add credits to a user')
        .addUserOption((o) =>
          o.setName('user').setDescription('User to give credits to').setRequired(true)
        )
        .addIntegerOption((o) =>
          o
            .setName('amount')
            .setDescription('How many credits to add')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(MAX_AMOUNT)
        )
    )
    .addSubcommand((s) =>
      s
        .setName('remove')
        .setDescription('Remove credits from a user')
        .addUserOption((o) =>
          o.setName('user').setDescription('User to take credits from').setRequired(true)
        )
        .addIntegerOption((o) =>
          o
            .setName('amount')
            .setDescription('How many credits to remove')
            .setRequired(true)
            .setMinValue(1)
            .setMaxValue(MAX_AMOUNT)
        )
    ),

  async execute(i) {
    const sub = i.options.getSubcommand();

    /* ----- view (anyone) ----- */
    if (sub === 'view') {
      const user = i.options.getUser('user') || i.user;

      const container = new ContainerBuilder()
        .addTextDisplayComponents(text('# Credit Balance'))
        .addSeparatorComponents(divider())
        .addTextDisplayComponents(
          text(`<:card:1579880948210737284> ${user} has **${fmt(getBalance(user.id))} credits**.`)
        );

      return i.reply(msg(withFooter(container), false, NO_PINGS));
    }

    /* ----- add / remove (the two hardcoded people only) ----- */
    if (!CREDIT_MANAGER_IDS.includes(i.user.id)) {
      return errorReply(i, 'You do not have permission to change credits.');
    }

    const user = i.options.getUser('user');
    const amount = i.options.getInteger('amount');

    if (user.bot) {
      return errorReply(i, 'Bots cannot have credits.');
    }

    const before = getBalance(user.id);
    let after;

    if (sub === 'add') {
      after = before + amount;
    } else {
      after = Math.max(0, before - amount);
    }

    if (after === 0) {
      delete credits[user.id];
    } else {
      credits[user.id] = after;
    }

    try {
      saveCredits();
    } catch (e) {
      console.error('[credits] save failed:', e);
      return errorReply(i, 'Could not save that change. Please try again.');
    }

    const changed = Math.abs(after - before);
    const title = sub === 'add' ? '# Credits Added' : '# Credits Removed';
    const line =
      sub === 'add'
        ? `<:card:1579880948210737284> **${fmt(changed)} credits** were added to ${user}.`
        : `<:card:1579880948210737284> **${fmt(changed)} credits** were removed from ${user}.`;

    const container = new ContainerBuilder()
      .addTextDisplayComponents(text(title))
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        text(
          `${line}\n` +
          `**Previous balance:** ${fmt(before)}\n` +
          `**New balance:** ${fmt(after)}\n` +
          `-# Updated by ${i.user}`
        )
      );

    return i.reply(msg(withFooter(container), false, NO_PINGS));
  },
};