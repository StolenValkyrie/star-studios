require('dotenv').config();

module.exports = {
  PREFIX: '!',
  FOOTER: 'https://cdn.phototourl.com/member/2026-11-30-65e80b78-e000-4075-bf72-f82db7e8f81d.png',

  // Banner for the verification panel + its log. Leave blank until you have one.
  VERIFY_BANNER: process.env.VERIFY_BANNER_URL || '',

  CH: {
    verifyPanel: process.env.VERIFY_CHANNEL_ID || '1550925130232889406',
    verifyLog: '1576944607512764557',
    supportPanel: process.env.SUPPORT_CHANNEL_ID || '1576253455016656927',
    ticketLog: '1576944559743569940',
    modLog: process.env.MOD_LOG_CHANNEL_ID || '1537384611326464051',
  },

  TOKEN: process.env.TOKEN,
  GUILD_ID: process.env.GUILD_ID,
  DOCKSYS_API_KEY: process.env.DOCKSYS_API_KEY,
  DOCKSYS_PID: process.env.DOCKSYS_PID, 
  VERIFIED_ROLE_ID: process.env.VERIFIED_ROLE_ID || '1549095395534045264',
  STAFF_ROLE_ID: process.env.STAFF_ROLE_ID || '1569378086590615613',
  TICKET_CATEGORY_ID: process.env.TICKET_CATEGORY_ID || '1537715612380430367',
};