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

const BANNER_URL = 'https://cdn.phototourl.com/member/2026-11-30-0acafdf6-ac3d-4fce-a2b1-b55c23128be3.png';

const AFFILIATES_BANNER_URL = 'https://cdn.phototourl.com/member/2026-12-03-3c56ae69-579f-4c55-924d-103a98bde2f9.png';

// Terms of Service, one entry per page
const TOS_PAGES = [
  // Page 1
  `# STAR STUDIOS™
## TERMS OF SERVICE
**Customer Guidelines & Order Policies**

Star Studios™ provides custom liveries and creative services for Roblox communities. By placing an order, you agree to the terms below.

## PAGE 1 — ORDERS & COMMUNICATION

### 1. Placing an Order
Submit orders through the official Star Studios™ order system. Include clear requirements, references, and any necessary details. An order is confirmed only after an executive or assigned designer accepts it.

### 2. Design Preview
Before payment, clients will receive a **test livery preview** to review the design direction and quality. This preview is a sample of the work Star Studios™ intends to create, not the completed order.

### 3. Communication
Keep order discussions in the assigned ticket or official order channel. Please remain respectful, provide requested details promptly, and avoid duplicate tickets or pressuring staff.`,

  // Page 2
  `## PAGE 2 — PRICING & PAYMENT

### 4. Pricing
Confirm the total price and included services with Star Studios™ before paying. Additional requests or changes beyond the agreed scope may require an updated price, which will be discussed before work continues.

### 5. Payment Methods
Accepted payment methods may include **gift cards, Robux, and Nitro or server boosts**. Availability and terms must be discussed and approved by Star Studios™ executives before payment.

### 6. Tax & Transaction Fees
Where a payment method applies a **30% platform tax or transaction deduction**, the client is responsible for covering that amount. This helps ensure Star Studios™ receives the agreed payment after the deduction. Studio Elite members are exempt from paying the 30% tax. The final amount will be confirmed with the client before payment is made.`,

  // Page 3
  `## PAGE 3 — DELIVERY, REVISIONS & REFUNDS

### 7. Delivery
Delivery times are estimates and may vary depending on order complexity, workload, and how quickly the client provides required information. Star Studios™ will provide updates if there are significant changes.

### 8. Revisions
Reasonable revisions that match the original agreed request may be included. Major changes, new requirements, or requests made after approval may require additional payment or a revised delivery estimate.

### 9. Refunds & Order Issues
If an order cannot be completed, the client should contact Star Studios™ management for review. Refund requests are assessed individually based on the order’s progress and any work already completed. Any approved refund arrangement will be communicated clearly.

### 10. Original Work & Use
Clients may use completed work for the purpose agreed upon when ordering. Do not resell, redistribute, or claim Star Studios™ work as your own unless permission has been granted.

For questions or order concerns, contact the Star Studios™ team through the official support system.`,
];

const COC_TEXT = `# Chain of Command
- <@&1569300861618884679>
- <@&1569319178903494737>
- <@&1569319671469965453>
- <@&1569320582191779861>
- <@&1569321680294387855>
- <@&1569321574299996180>
- <@&1569320870957289483>
- <@&1569326394754732144>
- <@&1569326580055150723>
- <@&1569326720601952276>
- <@&1569327085603000451>
- <@&1569327227311751218>
- <@&1569330695145259178>
- <@&1569330826158800996>
- <@&1537381945133113364>
- <@&1537382182820126831>
- <@&1549089985217433620>`;

const SERVICES_URL = 'https://discord.com/channels/1537352600700329994/1537371641724665937';

const ROBLOX_GROUP_URL = 'https://www.roblox.com/communities/164925613';

const AFFILIATES_REPLY = '## Affiliates\nOpen a ticket to become an affiliate for Star Studios™.';

// ──────────────────────────────────────────

/* ---------------- Terms of Service (paged) ---------------- */

function buildTosPage(page) {
  const last = TOS_PAGES.length - 1;
  const p = Math.min(Math.max(page, 0), last);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(text(TOS_PAGES[p]))
    .addSeparatorComponents(divider())
    .addActionRowComponents(
      row(
        new ButtonBuilder()
          .setCustomId(`tos_page:${p - 1}`)
          .setLabel('Previous')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(p === 0),
        new ButtonBuilder()
          .setCustomId(`tos_page:${p + 1}`)
          .setLabel('Next')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(p === last)
      )
    );

  // Footer at the very bottom, below the buttons
  if (FOOTER) {
    container.addSeparatorComponents(divider());
    container.addMediaGalleryComponents(gallery(FOOTER));
  }

  return container;
}

// "Terms of Services" button on the dashboard -> opens page 1
async function handleTerms(i) {
  return i.reply(msg(buildTosPage(0), true));
}

// Previous / Next buttons -> edits the same ephemeral message
async function handleTermsPage(i) {
  const page = parseInt(i.customId.split(':')[1], 10);

  return i.update(msg(buildTosPage(Number.isNaN(page) ? 0 : page)));
}

/* ---------------- Dropdown ---------------- */

async function handleSelect(i) {
  const choice = i.values[0];

  if (choice === 'coc') {
    const container = new ContainerBuilder()
      .addTextDisplayComponents(text(COC_TEXT));

    return i.reply(msg(container, true));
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
      .addMediaGalleryComponents(gallery(AFFILIATES_BANNER_URL))
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(text(AFFILIATES_REPLY));

    if (FOOTER) {
      container.addSeparatorComponents(divider());
      container.addMediaGalleryComponents(gallery(FOOTER));
    }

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
      text('## <:assistance:1577987401651847209> Need assistance?\nClick the button below to get support.')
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
          label: 'Chain of Command',
          description: 'Read our CoC',
          value: 'coc',
          emoji: { id: '1577986709214199828', name: 'coc' },
        },
        {
          label: 'Roblox Group',
          description: 'Visit our Roblox group',
          value: 'roblox_group',
          emoji: { id: '1577986959324749954', name: 'groups' },
        },
        {
          label: 'Affiliates',
          description: 'Learn about our affiliates',
          value: 'affiliates',
          emoji: { id: '1577266072673984533', name: 'partner' },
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
  handleTermsPage,
  handleSelect,
};