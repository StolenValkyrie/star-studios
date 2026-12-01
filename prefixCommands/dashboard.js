
const {
  ContainerBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  PermissionFlagsBits,
} = require('discord.js');

const { FOOTER } = require('../utils/config');
const { text, divider, gallery, msg, btn, row } = require('../utils/components');
const tickets = require('../utils/tickets');

// ───────────── CUSTOMIZE THESE ─────────────

const BANNER_URL = 'https://cdn.phototourl.com/member/2026-11-30-0acafdf6-ac3d-4fce-a2b1-b55c23128be3.png'; // Add your banner URL

const TOS_TEXT = 'By ordering from us, you agree to all of our ToS. (placeholder)';

const SERVICES_URL = 'https://discord.com/channels/1537352600700329994/1537371641724665937';

const ROBLOX_GROUP_URL = 'https://www.roblox.com/groups/';

const AFFILIATES_REPLY = 'affiliates here!';

// ──────────────────────────────────────────

async function handleTerms(i) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(text(TOS_TEXT));

  return i.reply(msg(container, true));
}

async function handleSelect(i) {
  const choice = i.values[0];

  if (choice === 'careers') {
    return tickets.openTicket(i, 'career');
  }

  if (choice === 'roblox_group') {
    const container = new ContainerBuilder()
      .addTextDisplayComponents(
        text('**Roblox Group**\nVisit our Roblox group below.')
      )
      .addActionRowComponents(
        row(
          new ButtonBuilder()
            .setLabel('Roblox Group')
            .setStyle(ButtonStyle.Link)
            .setURL(ROBLOX_GROUP_URL)
        )
      );

    return i.reply(msg(container, true));
  }

  if (choice === 'affiliates') {
    const container = new ContainerBuilder()
      .addTextDisplayComponents(text(AFFILIATES_REPLY));

    return i.reply(msg(container, true));
  }
}

module.exports = {
  name: 'dashboard',
  permissions: PermissionFlagsBits.Administrator,

  async execute(message) {
    if (!message.guild) {
      return message.reply('This command can only be used in a server.');
    }

    const container = new ContainerBuilder();

    // Banner
    if (BANNER_URL) {
      container.addMediaGalleryComponents(gallery(BANNER_URL));
    }

    // First separator
    container.addSeparatorComponents(divider());

    // Welcome text
    container.addTextDisplayComponents(
      text(
        '# Dashboard\n' +
        'Welcome to Star Studios. Select an option below to start your experience!'
      )
    );

    // Second separator
    container.addSeparatorComponents(divider());

    // Assistance text
    container.addTextDisplayComponents(
      text('## Need assistance?\nClick the button below to get support.')
    );

    // Assistance button
    container.addActionRowComponents(
      row(btn('ticket_open', 'Assistance', ButtonStyle.Primary))
    );

    // Separator
    container.addSeparatorComponents(divider());

    // TOS and Services
    container.addActionRowComponents(
      row(
        btn('dashboard_tos', 'Terms of Services'),
        new ButtonBuilder()
          .setLabel('Services')
          .setStyle(ButtonStyle.Link)
          .setURL(SERVICES_URL)
      )
    );

    // Dropdown
    const menu = new StringSelectMenuBuilder()
      .setCustomId('dashboard_options')
      .setPlaceholder('Explore Star options')
      .addOptions(
        {
          label: 'Careers',
          description: 'Open a Careers ticket',
          value: 'careers',
        },
        {
          label: 'Roblox Group',
          description: 'Visit our Roblox group',
          value: 'roblox_group',
        },
        {
          label: 'Affiliates',
          description: 'Learn about our affiliates',
          value: 'affiliates',
        }
      );

    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(menu)
    );

    // Footer
    if (FOOTER) {
      container.addSeparatorComponents(divider());
      container.addMediaGalleryComponents(gallery(FOOTER));
    }

    return message.channel.send(msg(container));
  },

  handleTerms,
  handleSelect,
};
