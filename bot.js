
const fs = require('node:fs');
const path = require('node:path');
const { randomInt, randomUUID } = require('node:crypto');
const { createCanvas } = require('@napi-rs/canvas');
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  Client,
  EmbedBuilder,
  escapeMarkdown,
  GatewayIntentBits,
  ModalBuilder,
  PermissionFlagsBits,
  REST,
  RoleSelectMenuBuilder,
  Routes,
  StringSelectMenuBuilder,
  SlashCommandBuilder,
  UserSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');

class BotError extends Error {}

const STATS_EDITOR_IDS = [
  '1330349371820081253',
];
const WELCOME_MANAGER_ID = '1330349371820081253';

const DEFAULT_FEATURES = {
  overview: true,
  awards: true,
  fixtures: true,
  schedule: true,
  standings: true,
  totw: true,
  comp_settings: true,
  stats_log: true,
  transfer_dashboard: true,
  teams: true,
  signings: true,
  loans: true,
  transfers: true,
  activity: true,
  settings: true,
  profiles: true,
};

const CONFIG_SECTIONS = [
  { key: 'overview', label: 'Overview', group: 'Competitions', description: 'League overview and competition information.' },
  { key: 'awards', label: 'Awards', group: 'Competitions', description: 'League awards and award tracking.' },
  { key: 'fixtures', label: 'Fixtures', group: 'Competitions', description: 'Competition fixtures.' },
  { key: 'schedule', label: 'Schedule', group: 'Competitions', description: 'Competition schedule.' },
  { key: 'standings', label: 'Standings', group: 'Competitions', description: 'League standings.' },
  { key: 'totw', label: 'TOTW', group: 'Competitions', description: 'Team of the week.' },
  { key: 'comp_settings', label: 'Comp Settings', group: 'Competitions', description: 'Competition settings.' },
  { key: 'stats_log', label: 'Stats Log', group: 'Competitions', description: 'Logged result message IDs by competition.' },
  { key: 'settings', label: 'Settings', group: 'Settings', description: 'Server manager role and league settings.' },
  { key: 'profiles', label: 'Edit Profile', group: 'Settings', description: 'Edit player profile details and stats.' },
  { key: 'transfer_dashboard', label: 'Dashboard', group: 'Transfers', description: 'Transfer dashboard.' },
  { key: 'teams', label: 'Teams', group: 'Transfers', description: 'Teams, managers, and team balances.' },
  { key: 'signings', label: 'Signings', group: 'Transfers', description: 'Player signings and release requests.' },
  { key: 'loans', label: 'Loans', group: 'Transfers', description: 'Player loans.' },
  { key: 'transfers', label: 'Transfers', group: 'Transfers', description: 'Player transfers and transfer fees.' },
  { key: 'activity', label: 'Activity', group: 'Transfers', description: 'League activity.' },
];

const PROFILE_DEFAULTS = {
  position: 'Not set',
  value: '$0',
  leaderboard_rank: 'Unranked',
  goals: '0',
  assists: '0',
  goalkeeper_clean_sheets: '0',
  defender_clean_sheets: '0',
  banner_url: '',
};

const PROFILE_FIELD_LIMITS = {
  position: 100,
  value: 100,
  leaderboard_rank: 100,
  goals: 16,
  assists: 16,
  goalkeeper_clean_sheets: 16,
  defender_clean_sheets: 16,
  banner_url: 500,
};

const PROFILE_POINT_WEIGHTS = {
  goals: 10,
  assists: 9,
  goalkeeper_clean_sheets: 24,
  defender_clean_sheets: 20,
};
const PROFILE_VALUE_REWARDS = {
  goals: 100000,
  assists: 50000,
  goalkeeper_clean_sheets: 75000,
  defender_clean_sheets: 75000,
};
const PROFILE_STAT_KEYS = Object.keys(PROFILE_POINT_WEIGHTS);
const MAX_PROFILE_STAT_COUNT = 10000;
const SIGNING_OFFER_DURATION_MS = 5 * 60 * 60 * 1000;
const SIGNING_OFFER_STATUSES = [
  'pending',
  'accepted',
  'declined',
  'expired',
  'cancelled',
  'delivery_failed',
];

const PROFILE_TIERS = [
  { name: 'Bronze', minimum: 0, color: 0xCD7F32 },
  { name: 'Silver', minimum: 75, color: 0xA7A9AC },
  { name: 'Gold', minimum: 175, color: 0xFFD700 },
  { name: 'Elite', minimum: 300, color: 0x2E8B57 },
  { name: 'Platinum', minimum: 600, color: 0x00A6A6 },
  { name: 'Champion', minimum: 800, color: 0xE34234 },
  { name: 'Unreal', minimum: 1000, color: 0x8A2BE2 },
];

const TABLE_COLUMNS = [
  { key: 'P', label: 'Played' },
  { key: 'W', label: 'Wins' },
  { key: 'D', label: 'Draws' },
  { key: 'L', label: 'Losses' },
  { key: 'GF', label: 'Goals for' },
  { key: 'GA', label: 'Goals against' },
  { key: 'GD', label: 'Goal difference' },
  { key: 'Pts', label: 'Points' },
  { key: 'Form', label: 'Recent form' },
];

function currentSeasonFixtures(competition) {
  return competition.fixtures.filter(
    (fixture) => fixture.season === undefined || fixture.season === competition.season,
  );
}

function generateRoundRobinFixtures(teamNames, season) {
  if (teamNames.length < 2) {
    throw new BotError('Enroll at least two teams before generating fixtures.');
  }
  if (teamNames.length > 25) {
    throw new BotError('A league can have at most 25 enrolled teams for fixture generation.');
  }

  const teams = [...teamNames];
  for (let index = teams.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [teams[index], teams[swapIndex]] = [teams[swapIndex], teams[index]];
  }
  if (teams.length % 2 !== 0) teams.push(null);

  const fixtures = [];
  const roundCount = teams.length - 1;
  for (let roundIndex = 0; roundIndex < roundCount; roundIndex += 1) {
    for (let matchIndex = 0; matchIndex < teams.length / 2; matchIndex += 1) {
      const first = teams[matchIndex];
      const second = teams[teams.length - 1 - matchIndex];
      if (!first || !second) continue;

      const homeTeam = randomInt(2) === 0 ? first : second;
      const awayTeam = homeTeam === first ? second : first;
      fixtures.push({
        id: randomUUID(),
        season,
        gameweek: roundIndex + 1,
        home_team: homeTeam,
        away_team: awayTeam,
        completed: false,
      });
    }

    const lastTeam = teams.pop();
    teams.splice(1, 0, lastTeam);
  }
  return fixtures;
}

function parseProfileValue(value) {
  const normalized = value.trim().replace(/^[$£]\s*/, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(normalized)) {
    throw new BotError('Player value must be a whole dollar amount, such as `$250,000`.');
  }
  const amount = Number(normalized.replaceAll(',', ''));
  if (!Number.isSafeInteger(amount)) {
    throw new BotError('Player value exceeds the maximum supported amount.');
  }
  return amount;
}

function colorNumber(color) {
  return Number.parseInt(color.slice(1), 16);
}

function randomTeamColor() {
  return `#${Array.from({ length: 3 }, () =>
    randomInt(64, 256).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function teamEmojiMarkup(value, guild) {
  const match = value.match(/^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/);
  if (!match) {
    throw new BotError('Paste a custom emoji from this server, or type `none` to remove it.');
  }
  const emoji = guild.emojis.cache.get(match[3]);
  if (!emoji) {
    throw new BotError('That emoji was not found in this server. Use one of this server’s custom emojis.');
  }
  return emoji.toString();
}

function teamFixtureLabel(teams, name) {
  const team = teams[name];
  if (team?.role_id) return `<@&${team.role_id}>`;
  const emoji = team?.emoji;
  return `${emoji ? `${emoji} ` : ''}**${escapeMarkdown(name)}**`;
}

class LeagueStore {
  constructor(filePath) {
    this.filePath = filePath;
    if (!fs.existsSync(filePath)) {
      this.write({ guilds: {} });
    }
    this.readRoot();
  }

  readRoot() {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch (error) {
      throw new Error(`Could not read league data at ${this.filePath}: ${error.message}`, {
        cause: error,
      });
    }

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(`League data at ${this.filePath} must be a JSON object.`);
    }
    if (!data.guilds) {
      if (!data.teams || typeof data.teams !== 'object' || !Array.isArray(data.release_requests)) {
        throw new Error(`League data at ${this.filePath} has an invalid format.`);
      }
      data = {
        guilds: {},
        legacy: { teams: data.teams, release_requests: data.release_requests },
      };
      this.write(data);
    }
    if (typeof data.guilds !== 'object' || Array.isArray(data.guilds)) {
      throw new Error(`League data at ${this.filePath} must contain a guilds object.`);
    }
    return data;
  }

  read(guildId) {
    const root = this.readRoot();
    if (!root.guilds[guildId]) {
      const guildData = Object.keys(root.guilds).length === 0 && root.legacy
        ? root.legacy
        : { teams: {}, release_requests: [] };
      root.guilds[guildId] = {
        teams: guildData.teams,
        release_requests: guildData.release_requests,
        features: { ...DEFAULT_FEATURES },
        profiles: {},
        signing_offers: [],
      };
      delete root.legacy;
      this.write(root);
    }

    const data = root.guilds[guildId];
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      let defaultsAdded = false;
      if (!data.teams) {
        data.teams = {};
        defaultsAdded = true;
      }
      if (!Array.isArray(data.release_requests)) {
        data.release_requests = [];
        defaultsAdded = true;
      }
      if (!Array.isArray(data.signing_offers)) {
        data.signing_offers = [];
        defaultsAdded = true;
      }
      const now = Date.now();
      data.signing_offers = data.signing_offers.filter((offer) => {
        if (
          !offer
          || typeof offer !== 'object'
          || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(offer.id)
          || !this.validId(offer.player_id)
          || !this.validId(offer.manager_id)
          || typeof offer.team_name !== 'string'
          || !offer.team_name
          || offer.team_name.length > 50
          || !Number.isSafeInteger(offer.created_at)
          || !Number.isSafeInteger(offer.expires_at)
          || offer.expires_at < offer.created_at
          || !SIGNING_OFFER_STATUSES.includes(offer.status)
        ) {
          defaultsAdded = true;
          return false;
        }
        offer.player_id = String(offer.player_id);
        offer.manager_id = String(offer.manager_id);
        if (offer.status === 'pending' && offer.expires_at <= now) {
          offer.status = 'expired';
          defaultsAdded = true;
        }
        return true;
      });
      if (!Array.isArray(data.competitions)) {
        data.competitions = [];
        defaultsAdded = true;
      }
      if (!Array.isArray(data.stats_log)) {
        data.stats_log = [];
        defaultsAdded = true;
      }
      if (Array.isArray(data.competitions)) {
        for (const competition of data.competitions) {
          if (!competition || typeof competition !== 'object') continue;
          if (
            Array.isArray(competition.columns)
            && competition.columns.join(',') === 'P,W,D,L,GF,GA,GD,Pts'
          ) {
            competition.columns = ['P', 'W', 'D', 'L', 'GD', 'Pts'];
            defaultsAdded = true;
          }
          if (!Array.isArray(competition.fixtures)) {
            competition.fixtures = [];
            defaultsAdded = true;
          }
          for (const fixture of competition.fixtures) {
            if (
              fixture
              && typeof fixture === 'object'
              && !Number.isSafeInteger(fixture.season)
            ) {
              fixture.season = Number.isSafeInteger(competition.season)
                ? competition.season
                : (Number.isSafeInteger(data.season) ? data.season : 1);
              defaultsAdded = true;
            }
          }
          if (
            !competition.fixture_posts
            || typeof competition.fixture_posts !== 'object'
            || Array.isArray(competition.fixture_posts)
          ) {
            competition.fixture_posts = {};
            defaultsAdded = true;
          }
          for (const [season, post] of Object.entries(competition.fixture_posts)) {
            if (
              !/^\d+$/.test(season)
              || !post
              || typeof post !== 'object'
              || !this.validId(post.channel_id)
              || !Number.isSafeInteger(post.total_messages)
              || post.total_messages < 1
              || !Array.isArray(post.message_ids)
              || post.message_ids.some((messageId) => !this.validId(messageId))
            ) {
              delete competition.fixture_posts[season];
              defaultsAdded = true;
              continue;
            }
            post.channel_id = String(post.channel_id);
            post.message_ids = post.message_ids.map(String);
          }
          if (
            !competition.gameweek_fixture_posts
            || typeof competition.gameweek_fixture_posts !== 'object'
            || Array.isArray(competition.gameweek_fixture_posts)
          ) {
            competition.gameweek_fixture_posts = {};
            defaultsAdded = true;
          }
          for (const [key, post] of Object.entries(competition.gameweek_fixture_posts)) {
            if (
              !/^\d+:\d+$/.test(key)
              || !post
              || typeof post !== 'object'
              || !this.validId(post.channel_id)
              || !Number.isSafeInteger(post.total_messages)
              || post.total_messages < 1
              || !Array.isArray(post.message_ids)
              || post.message_ids.some((messageId) => !this.validId(messageId))
            ) {
              delete competition.gameweek_fixture_posts[key];
              defaultsAdded = true;
              continue;
            }
            post.channel_id = String(post.channel_id);
            post.message_ids = post.message_ids.map(String);
          }
          if (
            !competition.standings_posts
            || typeof competition.standings_posts !== 'object'
            || Array.isArray(competition.standings_posts)
          ) {
            competition.standings_posts = {};
            defaultsAdded = true;
          }
          for (const [season, post] of Object.entries(competition.standings_posts)) {
            if (
              !/^\d+$/.test(season)
              || !post
              || typeof post !== 'object'
              || !this.validId(post.channel_id)
              || !this.validId(post.message_id)
            ) {
              delete competition.standings_posts[season];
              defaultsAdded = true;
              continue;
            }
            post.channel_id = String(post.channel_id);
            post.message_id = String(post.message_id);
          }
        }
      }
      if (
        !data.profiles
        || typeof data.profiles !== 'object'
        || Array.isArray(data.profiles)
      ) {
        data.profiles = {};
        defaultsAdded = true;
      }
      for (const [userId, profile] of Object.entries(data.profiles)) {
        if (
          !this.validId(userId)
          || !profile
          || typeof profile !== 'object'
          || Array.isArray(profile)
        ) {
          delete data.profiles[userId];
          defaultsAdded = true;
          continue;
        }
        for (const [key, defaultValue] of Object.entries(PROFILE_DEFAULTS)) {
          if (
            typeof profile[key] !== 'string'
            || profile[key].length > PROFILE_FIELD_LIMITS[key]
          ) {
            profile[key] = defaultValue;
            defaultsAdded = true;
          }
        }
        for (const key of Object.keys(PROFILE_POINT_WEIGHTS)) {
          if (
            !/^\d+$/.test(profile[key])
            || !Number.isSafeInteger(Number(profile[key]))
          ) {
            profile[key] = PROFILE_DEFAULTS[key];
            defaultsAdded = true;
          }
        }
        if (
          !profile.value_rewards
          || typeof profile.value_rewards !== 'object'
          || Array.isArray(profile.value_rewards)
        ) {
          profile.value_rewards = {};
          defaultsAdded = true;
        }
        for (const key of PROFILE_STAT_KEYS) {
          const currentCount = Number(profile[key]);
          const reward = profile.value_rewards[key];
          if (
            !reward
            || typeof reward !== 'object'
            || !Number.isSafeInteger(reward.count)
            || reward.count < currentCount
            || !Number.isSafeInteger(reward.total)
            || reward.total < 0
          ) {
            profile.value_rewards[key] = { count: currentCount, total: 0 };
            defaultsAdded = true;
          }
          const fixedTotal = profile.value_rewards[key].count * PROFILE_VALUE_REWARDS[key];
          if (profile.value_rewards[key].total !== fixedTotal) {
            profile.value_rewards[key].total = fixedTotal;
            defaultsAdded = true;
          }
        }
      }
      if (!Number.isSafeInteger(data.season) || data.season < 1) {
        data.season = 1;
        defaultsAdded = true;
      }
      if (!Number.isSafeInteger(data.default_team_budget) || data.default_team_budget < 0) {
        data.default_team_budget = 0;
        defaultsAdded = true;
      }
      if (data.manager_role_id !== null && !this.validId(data.manager_role_id)) {
        data.manager_role_id = null;
        defaultsAdded = true;
      } else if (!Object.hasOwn(data, 'manager_role_id')) {
        data.manager_role_id = null;
        defaultsAdded = true;
      }
      if (data.manager_role_id) {
        data.manager_role_id = String(data.manager_role_id);
      }
      if (
        !data.manager_role_assignments
        || typeof data.manager_role_assignments !== 'object'
        || Array.isArray(data.manager_role_assignments)
      ) {
        data.manager_role_assignments = {};
        defaultsAdded = true;
      }
      for (const [roleId, memberIds] of Object.entries(data.manager_role_assignments)) {
        if (!this.validId(roleId) || !Array.isArray(memberIds)) {
          delete data.manager_role_assignments[roleId];
          defaultsAdded = true;
          continue;
        }
        data.manager_role_assignments[roleId] = memberIds
          .filter((memberId) => this.validId(memberId))
          .map(String);
      }
      if (!data.features || typeof data.features !== 'object' || Array.isArray(data.features)) {
        data.features = {};
        defaultsAdded = true;
      }
      if (defaultsAdded) this.write(root);
    }
    if (
      !data
      || typeof data !== 'object'
      || !data.teams
      || typeof data.teams !== 'object'
      || Array.isArray(data.teams)
      || !Array.isArray(data.release_requests)
      || !Array.isArray(data.signing_offers)
      || !Array.isArray(data.stats_log)
      || !data.profiles
      || typeof data.profiles !== 'object'
      || Array.isArray(data.profiles)
      || !data.features
      || typeof data.features !== 'object'
      || Array.isArray(data.features)
    ) {
      throw new Error(`Invalid league data for server ${guildId} in ${this.filePath}.`);
    }
    let settingsChanged = false;
    for (const [key, enabled] of Object.entries(DEFAULT_FEATURES)) {
      if (typeof data.features[key] !== 'boolean') {
        data.features[key] = enabled;
        settingsChanged = true;
      }
    }
    for (const [name, team] of Object.entries(data.teams)) {
      if (
        !name
        || !team
        || typeof team !== 'object'
        || !this.validId(team.manager_id)
        || !Number.isSafeInteger(team.balance)
        || team.balance < 0
        || !Array.isArray(team.players)
        || team.players.some((playerId) => !this.validId(playerId))
      ) {
        throw new Error(`Invalid team data for ${JSON.stringify(name)} in ${this.filePath}.`);
      }

      team.manager_id = String(team.manager_id);
      team.players = team.players.map(String);
      if (team.role_id === undefined) {
        team.role_id = null;
        settingsChanged = true;
      } else if (team.role_id !== null && !this.validId(team.role_id)) {
        team.role_id = null;
        settingsChanged = true;
      } else if (team.role_id) {
        team.role_id = String(team.role_id);
      }
      if (typeof team.color !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(team.color)) {
        team.color = '#D00017';
        settingsChanged = true;
      }
      if (
        typeof team.emoji !== 'string'
        || (team.emoji && !/^<a?:[A-Za-z0-9_]{2,32}:\d{17,20}>$/.test(team.emoji))
      ) {
        team.emoji = '';
        settingsChanged = true;
      }
    }
    if (settingsChanged) this.write(root);
    return root;
  }

  ensureGuild(guildId) {
    this.read(guildId);
  }

  setWelcome(guildId, channelId, logoUrl) {
    if (!this.validId(channelId)) throw new BotError('Choose a valid welcome channel.');
    let url;
    try {
      url = new URL(logoUrl);
    } catch {
      throw new BotError('Enter a valid HTTPS image URL for the welcome logo.');
    }
    if (url.protocol !== 'https:' || logoUrl.length > 2048) {
      throw new BotError('The welcome logo must be an HTTPS image URL of at most 2048 characters.');
    }
    const root = this.read(guildId);
    root.guilds[guildId].welcome = { channel_id: String(channelId), logo_url: logoUrl };
    this.write(root);
  }

  featureEnabled(guildId, feature) {
    const league = this.read(guildId).guilds[guildId];
    if (!league.features[feature]) {
      const label = CONFIG_SECTIONS.find((section) => section.key === feature)?.label || feature;
      throw new BotError(`The **${label}** feature is turned off in this server.`);
    }
  }

  validId(id) {
    return (
      (typeof id === 'string' && /^\d+$/.test(id))
      || (typeof id === 'number' && Number.isSafeInteger(id) && id >= 0)
    );
  }

  write(data) {
    const temporaryPath = `${this.filePath}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(temporaryPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
      fs.renameSync(temporaryPath, this.filePath);
    } catch (error) {
      throw new Error(`Could not save league data at ${this.filePath}: ${error.message}`, {
        cause: error,
      });
    }
  }

  findTeam(data, name) {
    const found = Object.entries(data.teams).find(
      ([teamName]) => teamName.toLowerCase() === name.trim().toLowerCase(),
    );
    if (!found) {
      throw new BotError(`Team '${name}' does not exist.`);
    }
    return found;
  }

  playerTeam(data, playerId) {
    return Object.entries(data.teams).find(([, team]) =>
      team.players.includes(String(playerId)));
  }

  profile(guildId, userId) {
    if (!this.validId(userId)) throw new BotError('That Discord user ID is invalid.');
    const profiles = this.read(guildId).guilds[guildId].profiles;
    const profile = {
      ...PROFILE_DEFAULTS,
      ...(profiles[String(userId)] || {}),
    };
    profile.value_rewards ||= Object.fromEntries(
      PROFILE_STAT_KEYS.map((key) => [key, { count: Number(profile[key]), total: 0 }]),
    );
    const points = Object.entries(PROFILE_POINT_WEIGHTS).reduce(
      (total, [key, weight]) => total + Number(profile[key]) * weight,
      0,
    );
    if (!Number.isSafeInteger(points)) {
      throw new Error(`Profile points exceed the safe integer range for user ${userId}.`);
    }
    const tier = [...PROFILE_TIERS].reverse().find((item) => points >= item.minimum);
    const baseValue = parseProfileValue(profile.value);
    const rewardValue = PROFILE_STAT_KEYS.reduce(
      (total, key) => total + profile.value_rewards[key].total,
      0,
    );
    if (!Number.isSafeInteger(baseValue + rewardValue)) {
      throw new Error(`Profile value exceeds the safe integer range for user ${userId}.`);
    }
    return {
      ...profile,
      points: String(points),
      rank: tier.name,
      base_value: `$${baseValue.toLocaleString('en-US')}`,
      value: `$${(baseValue + rewardValue).toLocaleString('en-US')}`,
    };
  }

  updateProfile(guildId, userId, updates) {
    if (!this.validId(userId)) throw new BotError('That Discord user ID is invalid.');
    const root = this.read(guildId);
    const profiles = root.guilds[guildId].profiles;
    const profile = { ...PROFILE_DEFAULTS, ...(profiles[String(userId)] || {}) };
    profile.value_rewards ||= Object.fromEntries(
      PROFILE_STAT_KEYS.map((key) => [key, { count: Number(profile[key]), total: 0 }]),
    );
    for (const [key, value] of Object.entries(updates)) {
      if (
        !Object.hasOwn(PROFILE_DEFAULTS, key)
        || typeof value !== 'string'
        || value.length > PROFILE_FIELD_LIMITS[key]
      ) {
        throw new BotError(`The profile field '${key}' is invalid.`);
      }
      if (key === 'value') {
        profile.value = `$${parseProfileValue(value).toLocaleString('en-US')}`;
      } else {
        profile[key] = value;
      }
    }
    let points = 0;
    for (const [key, weight] of Object.entries(PROFILE_POINT_WEIGHTS)) {
      if (!/^\d+$/.test(profile[key]) || !Number.isSafeInteger(Number(profile[key]))) {
        throw new BotError(`${key.replaceAll('_', ' ')} must be a whole number equal to or greater than zero.`);
      }
      if (Number(profile[key]) > MAX_PROFILE_STAT_COUNT) {
        throw new BotError(`Each profile stat must be ${MAX_PROFILE_STAT_COUNT.toLocaleString()} or less.`);
      }
      points += Number(profile[key]) * weight;
      if (!Number.isSafeInteger(points)) {
        throw new BotError('These stats would exceed the maximum supported profile points.');
      }
    }
    for (const key of PROFILE_STAT_KEYS) {
      const currentCount = Number(profile.value_rewards[key].count);
      const updatedCount = Number(profile[key]);
      if (updatedCount > currentCount) {
        const reward = (updatedCount - currentCount) * PROFILE_VALUE_REWARDS[key];
        const total = profile.value_rewards[key].total + reward;
        if (!Number.isSafeInteger(total)) {
          throw new BotError('The profile value reward exceeds the maximum supported amount.');
        }
        profile.value_rewards[key] = { count: updatedCount, total };
      }
    }
    const baseValue = parseProfileValue(profile.value);
    const rewardValue = PROFILE_STAT_KEYS.reduce(
      (total, key) => total + profile.value_rewards[key].total,
      0,
    );
    if (!Number.isSafeInteger(baseValue + rewardValue)) {
      throw new BotError('The player value exceeds the maximum supported amount.');
    }
    profiles[String(userId)] = profile;
    this.write(root);
    return this.profile(guildId, userId);
  }

  addProfileValue(guildId, userId, amount) {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new BotError('Money to add must be a whole dollar amount greater than zero.');
    }
    const profile = this.profile(guildId, userId);
    const baseValue = parseProfileValue(profile.base_value);
    if (!Number.isSafeInteger(baseValue + amount)) {
      throw new BotError('The player value would exceed the maximum supported amount.');
    }
    const updatedProfile = this.updateProfile(guildId, userId, {
      value: String(baseValue + amount),
    });
    return { profile: updatedProfile, amount };
  }

  requireManager(team, managerId) {
    if (team.manager_id !== String(managerId)) {
      throw new BotError("Only this team's manager can run that command.");
    }
  }

  teamNameExists(guildId, name) {
    const league = this.read(guildId).guilds[guildId];
    return Object.keys(league.teams).some((teamName) =>
      teamName.toLowerCase() === name.trim().toLowerCase());
  }

  addTeam(guildId, name, managerId, balance, emoji = '', color = '#D00017', roleId = null) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    if (Object.keys(league.teams).some((teamName) => teamName.toLowerCase() === name.toLowerCase())) {
      throw new BotError(`A team named '${name}' already exists.`);
    }
    league.teams[name] = {
      manager_id: String(managerId),
      balance,
      players: [],
      emoji,
      color,
      role_id: roleId ? String(roleId) : null,
    };
    this.write(root);
  }

  deleteTeam(guildId, name) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const [canonicalName, team] = this.findTeam(league, name);
    delete league.teams[canonicalName];
    for (const competition of league.competitions) {
      competition.enrolled_teams = competition.enrolled_teams.filter(
        (teamName) => teamName !== canonicalName,
      );
      competition.fixtures = competition.fixtures.filter(
        (fixture) => fixture.home_team !== canonicalName && fixture.away_team !== canonicalName,
      );
    }
    this.write(root);
    return { teamName: canonicalName, team };
  }

  initializeTeamBudgets(guildId, amount) {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new BotError('Starting budget must be a whole number equal to or greater than zero.');
    }
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    league.default_team_budget = amount;
    for (const team of Object.values(league.teams)) {
      team.balance = amount;
    }
    this.write(root);
    return Object.keys(league.teams).length;
  }

  updateTeam(guildId, name, managerId, balance, emoji = null, color = null) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const [canonicalName, team] = this.findTeam(league, name);
    if (managerId) team.manager_id = String(managerId);
    if (balance !== null) team.balance = balance;
    if (emoji !== null) team.emoji = emoji;
    if (color !== null) team.color = color;
    this.write(root);
    return canonicalName;
  }

  setManagerRole(guildId, roleId) {
    const root = this.read(guildId);
    root.guilds[guildId].manager_role_id = roleId ? String(roleId) : null;
    this.write(root);
  }

  managerRole(guildId) {
    return this.read(guildId).guilds[guildId].manager_role_id;
  }

  trackManagerRoleAssignment(guildId, roleId, userId, assigned) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const ids = new Set(league.manager_role_assignments[roleId] || []);
    if (assigned) ids.add(String(userId));
    else ids.delete(String(userId));
    if (ids.size) league.manager_role_assignments[roleId] = [...ids];
    else delete league.manager_role_assignments[roleId];
    this.write(root);
  }

  competition(guildData, competitionId) {
    const competition = guildData.competitions.find((item) => item.id === competitionId);
    if (!competition) throw new BotError('That competition no longer exists.');
    return competition;
  }

  addResult(guildId, messageId, competitionName, submittedBy) {
    if (!/^\d{17,20}$/.test(messageId)) {
      throw new BotError('Enter a valid Discord message ID (17–20 digits).');
    }
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const competition = league.competitions.find(
      (item) => item.display_name.toLowerCase() === competitionName.trim().toLowerCase(),
    );
    if (!competition) {
      throw new BotError(`Competition '${competitionName}' does not exist in this server.`);
    }
    if (
      league.stats_log.some(
        (entry) => entry.competition_id === competition.id && entry.message_id === messageId,
      )
    ) {
      throw new BotError('That message is already in this competition’s Stats Log.');
    }
    league.stats_log.push({
      message_id: messageId,
      competition_id: competition.id,
      competition_name: competition.display_name,
      submitted_by: String(submittedBy),
      created_at: new Date().toISOString(),
    });
    this.write(root);
    return competition;
  }

  addCompetition(guildId, name, type) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    if (league.competitions.some((item) => item.display_name.toLowerCase() === name.toLowerCase())) {
      throw new BotError(`A competition named '${name}' already exists.`);
    }
    const competition = {
      id: randomUUID(),
      display_name: name,
      type,
      points: { win: 3, draw: 1, loss: 0 },
      columns: ['P', 'W', 'D', 'L', 'GD', 'Pts'],
      enrolled_teams: [],
      channels: { standings: null, fixtures: null, totw: null },
      gameweek: 1,
      season: league.season,
      fixtures: [],
      fixture_posts: {},
      gameweek_fixture_posts: {},
      standings_posts: {},
    };
    league.competitions.push(competition);
    this.write(root);
    return competition;
  }

  updateCompetition(guildId, competitionId, updates) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const competition = this.competition(league, competitionId);
    if (
      updates.display_name
      && league.competitions.some((item) =>
        item.id !== competitionId
        && item.display_name.toLowerCase() === updates.display_name.toLowerCase())
    ) {
      throw new BotError(`A competition named '${updates.display_name}' already exists.`);
    }
    Object.assign(competition, updates);
    this.write(root);
    return competition;
  }

  setCompetitionTeams(guildId, competitionId, teamNames) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const competition = this.competition(league, competitionId);
    const canonicalNames = teamNames.map((name) => this.findTeam(league, name)[0]);
    competition.enrolled_teams = [...new Set(canonicalNames)];
    this.write(root);
    return competition;
  }

  setCompetitionColumns(guildId, competitionId, columns) {
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    const allowed = new Set(TABLE_COLUMNS.map((column) => column.key));
    if (
      columns.length === 0
      || columns.some((column) => !allowed.has(column))
    ) {
      throw new BotError('Select at least one valid standings column.');
    }
    competition.columns = [...new Set(columns)];
    this.write(root);
    return competition;
  }

  setCompetitionChannel(guildId, competitionId, channelKey, channelId) {
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    if (!['standings', 'fixtures', 'totw'].includes(channelKey)) {
      throw new BotError('That Discord channel setting is not supported.');
    }
    competition.channels[channelKey] = channelId;
    this.write(root);
    return competition;
  }

  generateFixtures(guildId, competitionId) {
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    if (competition.type !== 'league') {
      throw new BotError('Automatic round-robin fixtures are only available for leagues.');
    }
    if (currentSeasonFixtures(competition).length) {
      throw new BotError(`**${competition.display_name}** already has fixtures for Season ${competition.season}.`);
    }
    const fixtures = generateRoundRobinFixtures(
      competition.enrolled_teams,
      competition.season,
    );
    competition.fixtures.push(...fixtures);
    this.write(root);
    return fixtures;
  }

  addFixture(guildId, competitionId, homeTeamName, awayTeamName, gameweek) {
    if (!Number.isSafeInteger(gameweek) || gameweek < 1 || gameweek > 1000) {
      throw new BotError('Gameweek must be a whole number from 1 to 1000.');
    }
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    if (competition.type !== 'league') {
      throw new BotError('Manual fixtures are only available for leagues.');
    }
    const enrolledTeams = new Map(
      competition.enrolled_teams.map((name) => [name.toLowerCase(), name]),
    );
    const homeTeam = enrolledTeams.get(homeTeamName.trim().toLowerCase());
    const awayTeam = enrolledTeams.get(awayTeamName.trim().toLowerCase());
    if (!homeTeam || !awayTeam) {
      throw new BotError('Both teams must be enrolled in this league.');
    }
    if (homeTeam === awayTeam) {
      throw new BotError('A team cannot play itself.');
    }
    const sameWeekFixtures = currentSeasonFixtures(competition)
      .filter((fixture) => fixture.gameweek === gameweek);
    if (sameWeekFixtures.some((fixture) =>
      [fixture.home_team, fixture.away_team].includes(homeTeam)
      || [fixture.home_team, fixture.away_team].includes(awayTeam))) {
      throw new BotError('Each team can only play once in a gameweek.');
    }
    const fixture = {
      id: randomUUID(),
      season: competition.season,
      gameweek,
      home_team: homeTeam,
      away_team: awayTeam,
      completed: false,
    };
    competition.fixtures.push(fixture);
    this.write(root);
    return fixture;
  }

  fixturePost(guildId, competitionId, season) {
    const competition = this.competition(
      this.read(guildId).guilds[guildId],
      competitionId,
    );
    return competition.fixture_posts[String(season)] || null;
  }

  prepareGameweekFixturePost(guildId, competitionId, season, gameweek, channelId, totalMessages) {
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    const key = `${season}:${gameweek}`;
    const existing = competition.gameweek_fixture_posts[key];
    if (!existing || existing.channel_id !== String(channelId)) {
      competition.gameweek_fixture_posts[key] = {
        channel_id: String(channelId),
        total_messages: totalMessages,
        message_ids: [],
      };
      this.write(root);
    } else if (existing.total_messages !== totalMessages) {
      existing.total_messages = totalMessages;
      this.write(root);
    }
    return competition.gameweek_fixture_posts[key];
  }

  recordGameweekFixturePostMessage(guildId, competitionId, season, gameweek, messageId, index) {
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    const record = competition.gameweek_fixture_posts[`${season}:${gameweek}`];
    if (!record) throw new Error('Gameweek fixture post tracking was not prepared.');
    if (Number.isSafeInteger(index) && index >= 0) {
      record.message_ids[index] = String(messageId);
      this.write(root);
    }
  }

  prepareFixturePost(guildId, competitionId, season, channelId, totalMessages) {
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    const key = String(season);
    const existing = competition.fixture_posts[key];
    if (!existing || existing.channel_id !== String(channelId)) {
      competition.fixture_posts[key] = {
        channel_id: String(channelId),
        total_messages: totalMessages,
        message_ids: [],
      };
      this.write(root);
    } else if (existing.total_messages !== totalMessages) {
      existing.total_messages = totalMessages;
      this.write(root);
    }
    return competition.fixture_posts[key];
  }

  recordFixturePostMessage(guildId, competitionId, season, messageId, index = null) {
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    const record = competition.fixture_posts[String(season)];
    if (!record) throw new Error('Fixture post tracking was not prepared.');
    if (Number.isSafeInteger(index) && index >= 0) {
      record.message_ids[index] = String(messageId);
      this.write(root);
    } else if (!record.message_ids.includes(String(messageId))) {
      record.message_ids.push(String(messageId));
      this.write(root);
    }
  }

  standingsPost(guildId, competitionId, season) {
    const competition = this.competition(
      this.read(guildId).guilds[guildId],
      competitionId,
    );
    return competition.standings_posts[String(season)] || null;
  }

  recordStandingsPost(guildId, competitionId, season, channelId, messageId) {
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    competition.standings_posts[String(season)] = {
      channel_id: String(channelId),
      message_id: String(messageId),
    };
    this.write(root);
  }

  deleteCompetition(guildId, competitionId) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const competition = this.competition(league, competitionId);
    league.competitions = league.competitions.filter((item) => item.id !== competitionId);
    league.stats_log = league.stats_log.filter((entry) => entry.competition_id !== competitionId);
    this.write(root);
    return competition.display_name;
  }

  changeCounter(guildId, competitionId, counter, amount) {
    const root = this.read(guildId);
    const competition = this.competition(root.guilds[guildId], competitionId);
    if (!['gameweek', 'season'].includes(counter) || ![-1, 1].includes(amount)) {
      throw new BotError('That competition counter is not supported.');
    }
    if (counter === 'season' && competition.season + amount < 1) {
      throw new BotError('Season cannot go below 1.');
    }
    if (counter === 'gameweek' && competition.gameweek + amount < 1) {
      throw new BotError('Gameweek cannot go below 1.');
    }
    competition[counter] += amount;
    this.write(root);
    return competition;
  }

  toggleFeature(guildId, feature) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    if (!Object.hasOwn(DEFAULT_FEATURES, feature)) {
      throw new BotError('Unknown league feature.');
    }
    league.features[feature] = !league.features[feature];
    this.write(root);
    return league.features[feature];
  }

  createSigningOffer(guildId, managerId, playerId, teamName) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const [canonicalName, team] = this.findTeam(league, teamName);
    this.requireManager(team, managerId);
    if (this.playerTeam(league, playerId)) {
      throw new BotError('That player is already on a team.');
    }
    const now = Date.now();
    const duplicate = league.signing_offers.some((offer) =>
      offer.status === 'pending'
      && offer.player_id === String(playerId)
      && offer.team_name.toLowerCase() === canonicalName.toLowerCase());
    if (duplicate) {
      throw new BotError('This player already has a pending signing offer from your team.');
    }
    const offer = {
      id: randomUUID(),
      player_id: String(playerId),
      manager_id: String(managerId),
      team_name: canonicalName,
      created_at: now,
      expires_at: now + SIGNING_OFFER_DURATION_MS,
      status: 'pending',
    };
    league.signing_offers.push(offer);
    const settled = league.signing_offers.filter((item) => item.status !== 'pending');
    const keepSettledIds = new Set(settled.slice(-50).map((item) => item.id));
    league.signing_offers = league.signing_offers.filter((item) =>
      item.status === 'pending' || keepSettledIds.has(item.id));
    this.write(root);
    return { ...offer, team: { ...team } };
  }

  setSigningOfferDeliveryFailed(guildId, offerId) {
    const root = this.read(guildId);
    const offer = root.guilds[guildId].signing_offers.find((item) => item.id === offerId);
    if (!offer || offer.status !== 'pending') return;
    offer.status = 'delivery_failed';
    this.write(root);
  }

  resolveSigningOffer(guildId, offerId, playerId, accepted) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const offer = league.signing_offers.find((item) => item.id === offerId);
    if (!offer) throw new BotError('This signing offer is no longer available.');
    if (offer.player_id !== String(playerId)) {
      throw new BotError('Only the player named in this offer can respond to it.');
    }
    if (offer.status === 'expired') {
      return { status: 'expired', teamName: offer.team_name };
    }
    if (offer.status !== 'pending') {
      return { status: offer.status, teamName: offer.team_name };
    }

    const now = Date.now();
    if (offer.expires_at <= now) {
      offer.status = 'expired';
      this.write(root);
      return { status: 'expired', teamName: offer.team_name };
    }

    if (accepted) {
      const team = league.teams[offer.team_name];
      if (!team || team.manager_id !== offer.manager_id) {
        offer.status = 'cancelled';
        this.write(root);
        return { status: 'cancelled', teamName: offer.team_name };
      }
      if (this.playerTeam(league, playerId)) {
        offer.status = 'cancelled';
        this.write(root);
        return { status: 'already_signed', teamName: offer.team_name };
      }
      team.players.push(String(playerId));
      offer.status = 'accepted';
      for (const otherOffer of league.signing_offers) {
        if (
          otherOffer.id !== offer.id
          && otherOffer.player_id === String(playerId)
          && otherOffer.status === 'pending'
        ) {
          otherOffer.status = 'cancelled';
        }
      }
    } else {
      offer.status = 'declined';
    }
    offer.decided_at = now;
    this.write(root);
    return { status: offer.status, teamName: offer.team_name };
  }

  requestRelease(guildId, playerId) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const membership = this.playerTeam(league, playerId);
    if (!membership) {
      throw new BotError('You must be on a team to request a release.');
    }
    const [teamName, team] = membership;
    const duplicate = league.release_requests.some(
      (request) => request?.player_id === String(playerId) && request?.team === teamName,
    );
    if (duplicate) {
      throw new BotError('You already have a pending release request.');
    }
    league.release_requests.push({ player_id: String(playerId), team: teamName });
    this.write(root);
    return [teamName, team.manager_id];
  }

  release(guildId, managerId, playerId) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const membership = this.playerTeam(league, playerId);
    if (!membership) {
      throw new BotError('That player is not on a team.');
    }
    const [teamName, team] = membership;
    this.requireManager(team, managerId);
    team.players = team.players.filter((id) => id !== String(playerId));
    league.release_requests = league.release_requests.filter(
      (request) => request?.player_id !== String(playerId),
    );
    this.write(root);
    return teamName;
  }

  movePlayer(guildId, managerId, playerId, destinationName) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const membership = this.playerTeam(league, playerId);
    if (!membership) {
      throw new BotError('That player is not on a team.');
    }
    const [sourceName, source] = membership;
    this.requireManager(source, managerId);
    const [canonicalDestination, destination] = this.findTeam(league, destinationName);
    if (sourceName.toLowerCase() === canonicalDestination.toLowerCase()) {
      throw new BotError('The destination must be a different team.');
    }
    source.players = source.players.filter((id) => id !== String(playerId));
    destination.players.push(String(playerId));
    league.release_requests = league.release_requests.filter(
      (request) => request?.player_id !== String(playerId),
    );
    this.write(root);
    return [sourceName, canonicalDestination];
  }

  transfer(guildId, managerId, playerId, destinationName, fee) {
    const root = this.read(guildId);
    const league = root.guilds[guildId];
    const membership = this.playerTeam(league, playerId);
    if (!membership) {
      throw new BotError('That player is not on a team.');
    }
    const [sourceName, source] = membership;
    this.requireManager(source, managerId);
    const [canonicalDestination, destination] = this.findTeam(league, destinationName);
    if (sourceName.toLowerCase() === canonicalDestination.toLowerCase()) {
      throw new BotError('The destination must be a different team.');
    }
    if (destination.balance < fee) {
      throw new BotError(
        `${canonicalDestination} has ${destination.balance} available, which is not enough to pay ${fee}.`,
      );
    }
    if (!Number.isSafeInteger(source.balance + fee)) {
      throw new BotError('That fee would exceed the maximum supported team balance.');
    }

    destination.balance -= fee;
    source.balance += fee;
    source.players = source.players.filter((id) => id !== String(playerId));
    destination.players.push(String(playerId));
    league.release_requests = league.release_requests.filter(
      (request) => request?.player_id !== String(playerId),
    );
    this.write(root);
    return [sourceName, canonicalDestination];
  }
}

const dataPath = path.resolve(process.env.LEAGUE_DATA_FILE || path.join(__dirname, 'data.json'));
const store = new LeagueStore(dataPath);
const commands = [
  new SlashCommandBuilder()
    .setName('leagueconfig')
    .setDescription('Open the server owner league configuration dashboard.'),
  new SlashCommandBuilder()
    .setName('profile')
    .setDescription('View a server member’s player profile.')
    .addUserOption((option) => option
      .setName('player')
      .setDescription('The server member whose profile to view')
      .setRequired(true)),
  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Show the server players with the most profile points.'),
  new SlashCommandBuilder()
    .setName('edit-stats')
    .setDescription('Edit a server member’s stats (authorized editors only).')
    .addUserOption((option) => option
      .setName('player')
      .setDescription('The server member whose stats to edit')
      .setRequired(true)),
  new SlashCommandBuilder()
    .setName('welcome')
    .setDescription('Set up automatic welcome messages.')
    .addChannelOption((option) => option
      .setName('channel')
      .setDescription('Channel for welcome messages')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(true))
    .addStringOption((option) => option
      .setName('logo')
      .setDescription('Permanent HTTPS image URL for the welcome logo')
      .setMaxLength(2048)
      .setRequired(true)),
  new SlashCommandBuilder()
    .setName('sign')
    .setDescription('Send a five-hour signing offer to a server member.')
    .addUserOption((option) => option.setName('player').setDescription('The server member to sign').setRequired(true))
    .addStringOption((option) => option.setName('team').setDescription('The team you manage').setRequired(true)),
  new SlashCommandBuilder()
    .setName('request-release')
    .setDescription('Ask your team manager to release you.'),
  new SlashCommandBuilder()
    .setName('release')
    .setDescription('Release a player from your team.')
    .addUserOption((option) => option.setName('player').setDescription('The server member to release').setRequired(true)),
  new SlashCommandBuilder()
    .setName('loan')
    .setDescription('Loan a player to another team.')
    .addUserOption((option) => option.setName('player').setDescription('The server member to loan').setRequired(true))
    .addStringOption((option) => option.setName('team').setDescription('The destination team').setRequired(true)),
  new SlashCommandBuilder()
    .setName('transfer')
    .setDescription('Transfer a player for a team fee.')
    .addUserOption((option) => option.setName('player').setDescription('The server member to transfer').setRequired(true))
    .addStringOption((option) => option.setName('team').setDescription('The destination team paying the fee').setRequired(true))
    .addIntegerOption((option) => option.setName('fee').setDescription("Amount to charge the destination team's balance").setMinValue(0).setRequired(true)),
  new SlashCommandBuilder()
    .setName('add-result')
    .setDescription('Add a Discord message ID to a competition Stats Log.')
    .addStringOption((option) => option.setName('message_id').setDescription('The ID of the result message').setRequired(true))
    .addStringOption((option) => option.setName('competition_name').setDescription('The existing competition name').setRequired(true)),
].map((command) => command.toJSON());

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });

function configEmbed(guild) {
  const league = store.read(guild.id).guilds[guild.id];
  const linesFor = (group) => CONFIG_SECTIONS
    .filter((section) => section.group === group)
    .map((section) => `${league.features[section.key] ? '🟢' : '⚫'} **${section.label}**`)
    .join('\n');
  const teams = Object.entries(league.teams);
  const teamSummary = teams.length
    ? teams.map(([name, team]) =>
      `**${name}** — manager <@${team.manager_id}> · balance **${team.balance}** · ${team.players.length} player(s)`,
    ).join('\n')
    : 'No teams yet. Use **Add Team** to get started.';

  const embed = new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(`${guild.name} · League Configuration`)
    .setDescription('Server owner dashboard. Select a section to view it or use the controls below to configure your league.')
    .addFields(
      { name: '🏆 COMPETITIONS', value: linesFor('Competitions'), inline: true },
      { name: '🔁 TRANSFERS', value: linesFor('Transfers'), inline: true },
      { name: '⚙️ SETTINGS', value: linesFor('Settings'), inline: true },
      { name: `🏟️ TEAMS (${teams.length})`, value: teamSummary.slice(0, 1024) },
    )
    .setFooter({ text: 'Green = enabled · Black = disabled · Settings are separate for each server' });

  return embed;
}

function sectionEmbed(guild, sectionKey, selectedCompetitionId = null) {
  const section = CONFIG_SECTIONS.find((item) => item.key === sectionKey);
  if (!section) throw new BotError('That league section does not exist.');

  if (sectionKey === 'overview') return overviewEmbed(guild, selectedCompetitionId);
  if (sectionKey === 'comp_settings') return competitionSettingsEmbed(guild, selectedCompetitionId);
  if (sectionKey === 'stats_log') return statsLogEmbed(guild, selectedCompetitionId);
  if (sectionKey === 'fixtures') return fixturesEmbed(guild, selectedCompetitionId);
  if (sectionKey === 'standings') return standingsEmbed(guild, selectedCompetitionId);
  if (sectionKey === 'teams') return teamsEmbed(guild);
  if (sectionKey === 'settings') return settingsEmbed(guild);
  if (sectionKey === 'profiles') return profileEditorEmbed(guild);

  const league = store.read(guild.id).guilds[guild.id];
  const embed = new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(`${section.label}`)
    .setDescription(`${section.description}\n\n*This area is ready for you to add its content.*`)
    .addFields(
      { name: 'SECTION', value: section.group, inline: true },
      { name: 'STATUS', value: league.features[section.key] ? '🟢 Enabled' : '⚫ Disabled', inline: true },
    )
    .setFooter({ text: `${guild.name} · League Configuration` });

  return embed;
}

function settingsEmbed(guild) {
  const league = store.read(guild.id).guilds[guild.id];
  const role = league.manager_role_id
    ? `<@&${league.manager_role_id}>`
    : '*No manager role selected*';
  const managerCount = new Set(
    Object.values(league.teams).map((team) => team.manager_id),
  ).size;
  return new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(`${guild.name} · Settings`)
    .setDescription('Choose which server role the bot should give to team managers.')
    .addFields(
      { name: 'MANAGER ROLE', value: role, inline: true },
      { name: 'TEAM MANAGERS', value: String(managerCount), inline: true },
      {
        name: 'ROLE BEHAVIOR',
        value: 'The selected role is added when someone becomes a team manager. The bot removes roles it assigned when a person no longer manages any team.',
      },
      {
        name: 'BOT PERMISSIONS',
        value: 'The bot needs **Manage Roles**, and its highest role must be above the selected manager role.',
      },
    )
    .setFooter({ text: 'Only the server owner can change league settings.' });
}

function playerProfileEmbed(guild, member) {
  const league = store.read(guild.id).guilds[guild.id];
  const profile = store.profile(guild.id, member.id);
  const membership = store.playerTeam(league, member.id);
  const teamName = membership ? membership[0] : 'Free Agent';
  const tier = PROFILE_TIERS.find((item) => item.name === profile.rank);
  const clean = (value) => escapeMarkdown(value.replace(/[\r\n]+/g, ' '));

  const embed = new EmbedBuilder()
    .setColor(tier.color)
    .setTitle(`${member.displayName} Player Profile`)
    .setThumbnail(member.displayAvatarURL({ size: 256 }))
    .addFields(
      {
        name: 'Player Info',
        value: `📌 Position: ${clean(profile.position)}\n⚽ Team: ${clean(teamName)}`,
      },
      {
        name: 'Player Progression',
        value: `🏅 Points: ${clean(profile.points)}\n📊 Rank: ${clean(profile.rank)}\n💵 Value: ${clean(profile.value)}\n🏆 Leaderboard Rank: ${clean(profile.leaderboard_rank)}`,
      },
      {
        name: 'Current Stats',
        value: `⚽ Goals: ${clean(profile.goals)}\n🎯 Assists: ${clean(profile.assists)}\n🧤 Clean Sheets (GK): ${clean(profile.goalkeeper_clean_sheets)}\n🧱 Clean Sheets (DEF): ${clean(profile.defender_clean_sheets)}`,
      },
    )
    .setFooter({ text: `${guild.name} · Player Profile` });
  if (profile.banner_url) embed.setImage(profile.banner_url);
  return embed;
}

function leaderboardEmbed(guild) {
  const league = store.read(guild.id).guilds[guild.id];
  const entries = Object.keys(league.profiles)
    .map((userId) => ({
      userId,
      profile: store.profile(guild.id, userId),
      membership: store.playerTeam(league, userId),
    }))
    .filter(({ profile }) => Number(profile.points) > 0)
    .sort((a, b) =>
      Number(b.profile.points) - Number(a.profile.points)
      || Number(b.profile.goals) - Number(a.profile.goals)
      || Number(b.profile.assists) - Number(a.profile.assists)
      || (Number(b.profile.goalkeeper_clean_sheets) + Number(b.profile.defender_clean_sheets))
        - (Number(a.profile.goalkeeper_clean_sheets) + Number(a.profile.defender_clean_sheets))
      || a.userId.localeCompare(b.userId))
    .slice(0, 10);
  const leadingTier = entries.length
    ? PROFILE_TIERS.find((tier) => tier.name === entries[0].profile.rank)
    : null;
  const embed = new EmbedBuilder()
    .setColor(leadingTier?.color || 0xB68D2C)
    .setTitle(`${guild.name} · Player Leaderboard`)
    .setDescription(
      'Top players ranked by profile points from goals, assists, and clean sheets.',
    )
    .setFooter({ text: 'Top 10 · Profile scoring system' });

  if (!entries.length) {
    return embed.addFields({
      name: 'NO PLAYER STATS YET',
      value: 'Authorized stat editors can add player stats with `/edit-stats`.',
    });
  }

  for (const [index, entry] of entries.entries()) {
    const { profile, membership, userId } = entry;
    const teamName = membership ? escapeMarkdown(membership[0]) : 'Free Agent';
    embed.addFields({
      name: `#${index + 1} · <@${userId}> · ${profile.rank} (${profile.points} pts)`,
      value: `Team: **${teamName}**\n⚽ ${profile.goals} goals · 🎯 ${profile.assists} assists · 🧤 ${profile.goalkeeper_clean_sheets} GK CS · 🛡️ ${profile.defender_clean_sheets} DEF CS`,
    });
  }
  return embed;
}

function profileEditorEmbed(guild, member = null) {
  const embed = new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(`${guild.name} · Edit Profile`)
    .setDescription(
      'Select a server member, then edit their profile details or current stats. Points and tier are calculated automatically.',
    );

  if (!member) {
    return embed.addFields(
      {
        name: 'POINT SCORING',
        value: '⚽ Goal: 10 points · 🎯 Assist: 9 points\n🧤 Goalkeeper clean sheet: 24 points · 🛡️ Defender clean sheet: 20 points',
      },
      {
        name: 'PLAYER VALUE REWARDS',
        value: `⚽ Goal: **$${PROFILE_VALUE_REWARDS.goals.toLocaleString('en-US')}** · 🎯 Assist: **$${PROFILE_VALUE_REWARDS.assists.toLocaleString('en-US')}**\n🧤 Clean sheet: **$${PROFILE_VALUE_REWARDS.goalkeeper_clean_sheets.toLocaleString('en-US')}** each (GK or DEF).`,
      },
      {
        name: 'PLAYER TIERS',
        value: PROFILE_TIERS
          .map((tier, index) => {
            const nextTier = PROFILE_TIERS[index + 1];
            const range = nextTier
              ? `${tier.minimum}–${nextTier.minimum - 1}`
              : `${tier.minimum}+`;
            return `• **${tier.name}:** ${range} points`;
          })
          .join('\n'),
      },
      {
        name: 'PLAYER PROFILE',
        value: 'Choose a member below to view their current profile and edit their details.',
      },
    );
  }

  const profile = store.profile(guild.id, member.id);
  const membership = store.playerTeam(store.read(guild.id).guilds[guild.id], member.id);
  const tier = PROFILE_TIERS.find((item) => item.name === profile.rank);
  return embed
    .setColor(tier.color)
    .setThumbnail(member.displayAvatarURL({ size: 128 }))
    .addFields(
      { name: 'PLAYER', value: `${member} · ${member.displayName}`, inline: true },
      { name: 'TEAM', value: membership ? membership[0] : 'Free Agent', inline: true },
      { name: 'PROFILE DETAILS', value: `Position: ${profile.position}\nPoints: ${profile.points} · Tier: ${profile.rank}\nValue: ${profile.value} · Leaderboard: ${profile.leaderboard_rank}` },
      { name: 'POINT SCORING', value: `⚽ ${profile.goals} goals × ${PROFILE_POINT_WEIGHTS.goals} · 🎯 ${profile.assists} assists × ${PROFILE_POINT_WEIGHTS.assists}\n🧤 ${profile.goalkeeper_clean_sheets} GK clean sheets × ${PROFILE_POINT_WEIGHTS.goalkeeper_clean_sheets} · 🛡️ ${profile.defender_clean_sheets} DEF clean sheets × ${PROFILE_POINT_WEIGHTS.defender_clean_sheets}` },
      { name: 'CURRENT STATS', value: `Goals: ${profile.goals} · Assists: ${profile.assists}\nClean Sheets (GK): ${profile.goalkeeper_clean_sheets} · Clean Sheets (DEF): ${profile.defender_clean_sheets}` },
    )
    .setFooter({ text: 'The member’s team and avatar are shown automatically on /profile.' });
}

function profileEditorComponents(guild, selectedUserId = null) {
  const userSelector = new UserSelectMenuBuilder()
    .setCustomId('leagueconfig:profiles:player')
    .setPlaceholder('Choose a server member to edit')
    .setMinValues(1)
    .setMaxValues(1);
  if (selectedUserId) userSelector.setDefaultUsers(selectedUserId);

  return [
    sectionNavigationRow('profiles'),
    new ActionRowBuilder().addComponents(userSelector),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`leagueconfig:profiles:details:${selectedUserId || 'none'}`)
        .setLabel('Edit Profile Details')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(!selectedUserId),
      new ButtonBuilder()
        .setCustomId(`leagueconfig:profiles:stats:${selectedUserId || 'none'}`)
        .setLabel('Edit Current Stats')
        .setStyle(ButtonStyle.Success)
        .setDisabled(!selectedUserId),
      new ButtonBuilder()
        .setCustomId(`leagueconfig:profiles:money:${selectedUserId || 'none'}`)
        .setLabel('Add Money')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!selectedUserId),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('leagueconfig:home')
        .setLabel('Dashboard')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

function addProfileTextInput(modal, profile, key, label, placeholder) {
  const input = new TextInputBuilder()
    .setCustomId(key)
    .setLabel(label)
    .setPlaceholder(placeholder)
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(PROFILE_FIELD_LIMITS[key]);
  const value = key === 'value' ? profile.base_value : profile[key];
  if (value) input.setValue(value);
  modal.addComponents(new ActionRowBuilder().addComponents(input));
}

function profileDetailsModal(guildId, userId) {
  const profile = store.profile(guildId, userId);
  const modal = new ModalBuilder()
    .setCustomId(`leagueconfig:profiles:modal:details:${guildId}:${userId}`)
    .setTitle('Edit Profile Details');
  for (const [key, label, placeholder] of [
    ['position', 'Position', 'Example: Defender'],
    ['value', 'Starting value', 'Example: $0'],
    ['leaderboard_rank', 'Leaderboard rank', 'Example: #571'],
  ]) {
    addProfileTextInput(modal, profile, key, label, placeholder);
  }
  return modal;
}

function profileStatsModal(guildId, userId, statsOnly = false) {
  const profile = store.profile(guildId, userId);
  const modal = new ModalBuilder()
    .setCustomId(`leagueconfig:profiles:modal:${statsOnly ? 'stats-only' : 'stats'}:${guildId}:${userId}`)
    .setTitle('Edit Current Stats');
  const fields = [
    ['goals', 'Goals'],
    ['assists', 'Assists'],
    ['goalkeeper_clean_sheets', 'Clean sheets (GK)'],
    ['defender_clean_sheets', 'Clean sheets (DEF)'],
  ];
  if (!statsOnly) fields.push(['banner_url', 'Profile banner image URL']);
  for (const [key, label] of fields) {
    addProfileTextInput(
      modal,
      profile,
      key,
      label,
      key === 'banner_url' ? 'Optional HTTPS image URL; leave blank to remove' : 'Whole number',
    );
  }
  return modal;
}

function profileMoneyModal(guildId, userId) {
  return new ModalBuilder()
    .setCustomId(`leagueconfig:profiles:money-modal:${guildId}:${userId}`)
    .setTitle('Add Player Money')
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('amount')
        .setLabel('Amount to add in dollars')
        .setPlaceholder('Example: 500000')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(16),
    ));
}

function teamsEmbed(guild, filter = '', page = 0) {
  const league = store.read(guild.id).guilds[guild.id];
  const allTeams = Object.entries(league.teams)
    .sort(([nameA], [nameB]) => nameA.localeCompare(nameB));
  const teams = allTeams.filter(([name, team]) =>
    !filter
    || name.toLowerCase().includes(filter.toLowerCase())
    || team.manager_id.includes(filter));
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(teams.length / pageSize));
  const currentPage = Math.min(Math.max(page, 0), pageCount - 1);
  const pageTeams = teams.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const embed = new EmbedBuilder()
    .setColor(colorNumber(pageTeams[0]?.[1].color || '#D00017'))
    .setTitle(`${guild.name} · Teams`)
    .setDescription(
      `${filter ? `Search: **${filter}** · ` : ''}${teams.length} of ${allTeams.length} team(s) · Page ${currentPage + 1}/${pageCount}`,
    )
    .setFooter({
      text: `Default budget: £${league.default_team_budget.toLocaleString('en-GB')} · Each team shows its solid accent color`,
    });

  if (pageTeams.length === 0) {
    embed.addFields({
      name: filter ? 'NO MATCHING TEAMS' : 'NO TEAMS YET',
      value: filter
        ? 'No teams match this search. Try another name or manager ID.'
        : 'Create your first team below.',
    });
  } else {
    for (const [name, team] of pageTeams) {
      const badge = name.trim().slice(0, 2).toUpperCase() || 'T';
      embed.addFields({
        name: `${team.emoji || '⚽'} ${badge}  ${name}`,
        value: `👤 Manager: <@${team.manager_id}>\n👥 Players: **${team.players.length}**\n💰 Budget: **£${team.balance.toLocaleString('en-GB')}**\n🎨 Team color: \`${team.color}\``,
      });
    }
  }
  return embed;
}

function overviewEmbed(guild, selectedCompetitionId = null) {
  const league = store.read(guild.id).guilds[guild.id];
  const competitions = league.competitions;
  const selected = competitions.find((item) => item.id === selectedCompetitionId)
    || competitions[0]
    || null;
  const fixtures = competitions.flatMap((item) => item.fixtures);
  const completed = fixtures.filter((fixture) => fixture.completed).length;
  const currentWeekFixtures = selected
    ? selected.fixtures.filter((fixture) => fixture.gameweek === selected.gameweek)
    : [];
  const weekCompleted = currentWeekFixtures.filter((fixture) => fixture.completed).length;
  const competitionLabel = selected ? selected.display_name : 'No competition selected';

  return new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(`${guild.name} · Overview`)
    .setDescription('League overview and gameweek management.')
    .addFields(
      { name: '🏆 COMPETITIONS', value: `**${competitions.length}**\n${competitions.length} configured`, inline: true },
      { name: '📅 GW PROGRESS', value: `**${weekCompleted}/${currentWeekFixtures.length}**\n${currentWeekFixtures.length - weekCompleted} remaining`, inline: true },
      { name: '🕒 TOTAL FIXTURES', value: `**${fixtures.length}**\n${completed} completed`, inline: true },
      { name: '👥 TEAMS', value: `**${Object.keys(league.teams).length}**\nregistered`, inline: true },
      {
        name: `GAMEWEEK MANAGEMENT · ${competitionLabel}`,
        value: selected ? `Current gameweek: **GW ${selected.gameweek}**` : 'Add a league or cup in Comp Settings to begin.',
      },
      {
        name: `SEASON MANAGEMENT · ${competitionLabel}`,
        value: selected ? `Current season: **Season ${selected.season}**` : `Server season: **Season ${league.season}**`,
      },
    )
    .setFooter({ text: 'Select a competition below to manage its gameweek and season.' });
}

function competitionSettingsEmbed(guild, selectedCompetitionId = null) {
  const league = store.read(guild.id).guilds[guild.id];
  const competition = league.competitions.find((item) => item.id === selectedCompetitionId)
    || league.competitions[0]
    || null;
  const embed = new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(`${guild.name} · Competition Settings`)
    .setDescription('Create and configure your leagues and cups. Select a competition or add a new one.')
    .setFooter({ text: 'Competition settings are saved automatically for this server.' });

  if (!competition) {
    return embed.addFields({
      name: 'COMPETITIONS',
      value: 'No leagues or cups configured yet. Use **+ New Competition** to create one.',
    });
  }

  const channelName = (channelId) => channelId ? `<#${channelId}>` : 'Not set';
  embed.addFields(
    { name: 'DISPLAY NAME', value: `**${competition.display_name}**`, inline: true },
    { name: 'FORMAT', value: competition.type === 'league' ? 'League · round-robin table' : 'Cup · knockout competition', inline: true },
    {
      name: 'POINTS SYSTEM',
      value: competition.type === 'league'
        ? `Win **${competition.points.win}** · Draw **${competition.points.draw}** · Loss **${competition.points.loss}**`
        : 'Used for league standings.',
      inline: true,
    },
    { name: 'TABLE COLUMNS', value: competition.columns.join(' · ') || 'None selected' },
    {
      name: `TEAM ENROLLMENT (${competition.enrolled_teams.length})`,
      value: competition.enrolled_teams.length
        ? competition.enrolled_teams.map((name) => `• ${name}`).join('\n').slice(0, 1024)
        : 'No teams enrolled.',
    },
    {
      name: 'DISCORD CHANNELS',
      value: `Standings: ${channelName(competition.channels.standings)}\nFixtures: ${channelName(competition.channels.fixtures)}\nTOTW: ${channelName(competition.channels.totw)}`,
    },
    {
      name: '⚠️ DANGER ZONE',
      value: 'Delete this competition and its configuration. This cannot be undone.',
    },
  );
  return embed;
}

function statsLogEmbed(guild, selectedCompetitionId = null) {
  const league = store.read(guild.id).guilds[guild.id];
  const competition = league.competitions.find((item) => item.id === selectedCompetitionId)
    || league.competitions[0]
    || null;
  const embed = new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(`${guild.name} · Stats Log`)
    .setDescription('Result message IDs recorded by competition. Use `/add-result` to add an entry.')
    .setFooter({ text: 'Only the server owner can add result entries.' });

  if (!competition) {
    return embed.addFields({
      name: 'NO COMPETITIONS',
      value: 'Create a league or cup in Comp Settings before adding results.',
    });
  }

  const entries = league.stats_log
    .filter((entry) => entry.competition_id === competition.id)
    .slice(-10)
    .reverse();
  const log = entries.length
    ? entries.map((entry) => {
      const timestamp = Math.floor(new Date(entry.created_at).getTime() / 1000);
      return `• Message ID \`${entry.message_id}\` · added by <@${entry.submitted_by}> · <t:${timestamp}:R>`;
    }).join('\n').slice(0, 1024)
    : 'No result messages logged for this competition yet.';

  return embed.addFields(
    { name: 'COMPETITION', value: `**${competition.display_name}**`, inline: true },
    { name: `RESULT MESSAGES (${league.stats_log.filter((entry) => entry.competition_id === competition.id).length})`, value: log },
  );
}

function fixturesEmbed(guild, selectedCompetitionId = null, selectedGameweek = null) {
  const league = store.read(guild.id).guilds[guild.id];
  const competition = league.competitions.find((item) => item.id === selectedCompetitionId)
    || league.competitions.find((item) => item.type === 'league')
    || league.competitions[0]
    || null;
  const embed = new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(competition ? `${competition.display_name} · Fixtures` : `${guild.name} · Fixtures`)
    .setFooter({ text: `${guild.name} · League Configuration` });

  if (!competition) {
    return embed
      .setDescription('No fixtures yet. Create a league in Comp Settings to get started.')
      .addFields({ name: 'NO LEAGUES', value: 'Create a league and enroll at least two teams before generating fixtures.' });
  }

  const allFixtures = currentSeasonFixtures(competition)
    .slice()
    .sort((a, b) => a.gameweek - b.gameweek);
  const competitionType = competition.type === 'league' ? 'LEAGUE' : 'CUP';
  const summary = `**${competitionType}**  ·  **SEASON ${competition.season}**  ·  ${allFixtures.length} fixture(s) total\nFixtures channel: ${competition.channels.fixtures ? `<#${competition.channels.fixtures}>` : 'Not set'}`
    + (selectedGameweek ? `\nSelected gameweek: **GW ${selectedGameweek}**` : '');
  embed.setDescription(summary);
  if (!allFixtures.length) {
    embed.addFields({
      name: 'No fixtures yet',
      value: competition.type === 'league'
        ? 'In **Comp Settings → Team Enrollment**, select at least two teams for this league. Then use **⚡ Generate Fixtures**. Set a Fixtures channel to publish the schedule.'
        : 'Automatic schedule generation is available for leagues.',
    });
    return embed;
  }

  const fixtures = selectedGameweek
    ? allFixtures.filter((fixture) => fixture.gameweek === selectedGameweek)
    : allFixtures;
  const lines = fixtures.map((fixture) =>
    `**GW ${fixture.gameweek}**  ·  ${teamFixtureLabel(league.teams, fixture.home_team)}  vs  ${teamFixtureLabel(league.teams, fixture.away_team)}`,
  );
  const scheduleHeader = `**${selectedGameweek ? `GAMEWEEK ${selectedGameweek}` : 'SCHEDULE'} (${fixtures.length})**`;
  const visibleLines = [];
  let visibleLength = summary.length + scheduleHeader.length + 2;
  for (const line of lines) {
    if (visibleLength + line.length + 1 > 3900) break;
    visibleLines.push(line);
    visibleLength += line.length + 1;
  }
  const remaining = lines.length - visibleLines.length;
  if (remaining > 0) {
    visibleLines.push(`… and **${remaining}** more fixture(s). Check the configured Fixtures channel for the complete schedule.`);
  }
  return embed.setDescription(
    `${summary}\n\n${scheduleHeader}\n${visibleLines.join('\n')}`.slice(0, 4096),
  );
}

function calculateStandings(competition) {
  const rows = new Map(competition.enrolled_teams.map((team) => [team, {
    team,
    P: 0,
    W: 0,
    D: 0,
    L: 0,
    GF: 0,
    GA: 0,
    GD: 0,
    Pts: 0,
    form: [],
  }]));
  const fixtures = currentSeasonFixtures(competition)
    .filter((fixture) =>
      fixture.completed
      && Number.isSafeInteger(fixture.home_score)
      && fixture.home_score >= 0
      && Number.isSafeInteger(fixture.away_score)
      && fixture.away_score >= 0)
    .sort((a, b) => a.gameweek - b.gameweek);

  for (const fixture of fixtures) {
    const home = rows.get(fixture.home_team);
    const away = rows.get(fixture.away_team);
    if (!home || !away) continue;

    home.P += 1;
    away.P += 1;
    home.GF += fixture.home_score;
    home.GA += fixture.away_score;
    away.GF += fixture.away_score;
    away.GA += fixture.home_score;
    if (fixture.home_score > fixture.away_score) {
      home.W += 1;
      away.L += 1;
      home.Pts += competition.points.win;
      away.Pts += competition.points.loss;
      home.form.push('W');
      away.form.push('L');
    } else if (fixture.home_score < fixture.away_score) {
      away.W += 1;
      home.L += 1;
      away.Pts += competition.points.win;
      home.Pts += competition.points.loss;
      away.form.push('W');
      home.form.push('L');
    } else {
      home.D += 1;
      away.D += 1;
      home.Pts += competition.points.draw;
      away.Pts += competition.points.draw;
      home.form.push('D');
      away.form.push('D');
    }
  }

  return [...rows.values()]
    .map((row) => ({ ...row, GD: row.GF - row.GA, form: row.form.slice(-5).join('') || '-' }))
    .sort((a, b) =>
      b.Pts - a.Pts
      || b.GD - a.GD
      || b.GF - a.GF
      || a.team.localeCompare(b.team));
}

function standingsEmbed(guild, selectedCompetitionId = null, graphic = false) {
  const league = store.read(guild.id).guilds[guild.id];
  const competition = league.competitions.find((item) => item.id === selectedCompetitionId)
    || league.competitions.find((item) => item.type === 'league')
    || league.competitions[0]
    || null;
  const embed = new EmbedBuilder()
    .setColor(colorNumber(
      competition?.enrolled_teams[0]
        ? league.teams[competition.enrolled_teams[0]]?.color || '#B68D2C'
        : '#B68D2C',
    ))
    .setTitle(competition
      ? graphic
        ? `${competition.display_name} · GMWK ${competition.gameweek}`
        : `${competition.display_name} · Standings`
      : `${guild.name} · Standings`)
    .setFooter({ text: `${guild.name} · Season ${competition?.season || league.season}` });

  if (!competition) {
    return embed.setDescription('Create a league in Comp Settings to set up standings.');
  }
  if (competition.type !== 'league') {
    return embed.setDescription('Standings are available for leagues. Select a league to view or post its table.');
  }

  const columns = competition.columns;
  const rows = calculateStandings(competition);
  const description = `**LEAGUE TABLE · SEASON ${competition.season}**\n`
    + `Points: win ${competition.points.win} · draw ${competition.points.draw} · loss ${competition.points.loss}`;
  if (graphic) {
    return embed.setDescription(`Season ${competition.season} · ${rows.length} teams`);
  }
  embed.setDescription(description);
  if (!rows.length) {
    return embed.addFields({
      name: 'NO TEAMS ENROLLED',
      value: 'Enroll teams in Comp Settings → Team Enrollment before posting standings.',
    });
  }

  const teamWidth = 18;
  const valuesForColumn = (column) => rows.map((row) =>
    String(column === 'Form' ? row.form : row[column]));
  const columnWidths = columns.map((column) =>
    Math.max(4, column.length, ...valuesForColumn(column).map((value) => value.length)));
  const formatCell = (value, width, alignRight = false) => {
    const text = String(value).replace(/[\r\n`]/g, ' ');
    return alignRight ? text.padStart(width) : text.padEnd(width);
  };
  const header = [
    formatCell('#', 2),
    formatCell('TEAM', teamWidth),
    ...columns.map((column, index) =>
      formatCell(column.toUpperCase(), columnWidths[index], true)),
  ].join('  ');
  const tableRows = rows.map((row, index) => {
    const teamName = row.team.replace(/[\r\n`]/g, ' ');
    const emoji = league.teams[row.team]?.emoji || '';
    const displayEmoji = /^<a?:[A-Za-z0-9_]{2,32}:\d{17,20}>$/.test(emoji) ? '⚽' : emoji;
    const teamCell = `${displayEmoji ? `${displayEmoji} ` : ''}${teamName}`;
    return [
      formatCell(index + 1, 2, true),
      formatCell(teamCell.length > teamWidth ? `${teamCell.slice(0, teamWidth - 1)}…` : teamCell, teamWidth),
      ...columns.map((column, columnIndex) =>
        formatCell(column === 'Form' ? row.form : row[column], columnWidths[columnIndex], true)),
    ].join('  ');
  });
  embed.setDescription(`${description}\n\n\`\`\`\n${header}\n${'-'.repeat(header.length)}\n${tableRows.join('\n')}\n\`\`\``);
  return embed;
}

function standingsImage(competition, guildData, rows = calculateStandings(competition)) {
  const width = 1050;
  const rowHeight = 58;
  const height = 190 + rows.length * rowHeight;
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  const roundRect = (x, y, rectWidth, rectHeight, radius, color) => {
    context.beginPath();
    context.roundRect(x, y, rectWidth, rectHeight, radius);
    context.fillStyle = color;
    context.fill();
  };
  const fitText = (text, maxWidth) => {
    let result = String(text);
    while (result && context.measureText(result).width > maxWidth) {
      result = `${result.slice(0, -2)}…`;
    }
    return result;
  };
  const columns = competition.columns;
  const left = 34;
  const right = width - 34;
  const rankWidth = 62;
  const teamWidth = 360;
  const statsWidth = (right - left - rankWidth - teamWidth) / columns.length;
  const headerY = 112;
  const firstRowY = 146;
  const background = '#32323A';
  const card = '#0D0D10';

  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  roundRect(18, 14, width - 36, height - 28, 22, card);
  context.fillStyle = '#F2E500';
  context.fillRect(18, 34, 7, height - 68);

  context.textBaseline = 'middle';
  context.textAlign = 'left';
  context.font = '700 29px Arial';
  context.fillStyle = '#F5F5F7';
  context.fillText(competition.display_name, left, 52);

  const abbreviation = competition.display_name
    .split(/\s+/)
    .map((word) => word[0] || '')
    .join('')
    .slice(0, 3)
    .toUpperCase();
  context.beginPath();
  context.arc(right - 22, 52, 18, 0, Math.PI * 2);
  context.fillStyle = '#D6AF36';
  context.fill();
  context.textAlign = 'center';
  context.font = '700 12px Arial';
  context.fillStyle = '#171717';
  context.fillText(abbreviation, right - 22, 53);

  context.strokeStyle = '#28282D';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(left, 84);
  context.lineTo(right, 84);
  context.stroke();

  const rankX = left + rankWidth / 2;
  const teamX = left + rankWidth + 18;
  context.textAlign = 'center';
  context.font = '700 13px Arial';
  context.fillStyle = '#77777F';
  context.fillText('POS', rankX, headerY);
  context.textAlign = 'left';
  context.fillText('TEAM', teamX, headerY);
  columns.forEach((column, index) => {
    context.textAlign = 'center';
    context.fillText(column.toUpperCase(), left + rankWidth + teamWidth + statsWidth * (index + 0.5), headerY);
  });

  const rankColors = ['#2868FF', '#A89400', '#20A6D8', '#19A85A', '#1D51BC', '#167AA4'];
  rows.forEach((row, index) => {
    const y = firstRowY + index * rowHeight;
    if (index % 2 === 1) {
      context.fillStyle = '#111114';
      context.fillRect(left, y - 25, right - left, rowHeight);
    }
    context.strokeStyle = '#202024';
    context.beginPath();
    context.moveTo(left, y + 28);
    context.lineTo(right, y + 28);
    context.stroke();

    const rankColor = rankColors[index] || '#303036';
    roundRect(left + 3, y - 17, 36, 34, 9, `${rankColor}28`);
    context.strokeStyle = `${rankColor}88`;
    context.strokeRect(left + 3.5, y - 16.5, 35, 33);
    context.textAlign = 'center';
    context.font = '700 17px Arial';
    context.fillStyle = index < 6 ? rankColor : '#E5E5E7';
    context.fillText(String(index + 1), left + 21, y + 1);

    const team = guildData.teams[row.team];
    const teamColor = /^#[0-9A-F]{6}$/i.test(team?.color || '')
      ? team.color
      : '#4B5563';
    roundRect(teamX, y - 19, 38, 38, 10, teamColor);
    const initials = row.team.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
    context.textAlign = 'center';
    context.font = '700 14px Arial';
    context.fillStyle = '#FFFFFF';
    context.fillText(initials, teamX + 19, y);

    context.textAlign = 'left';
    context.font = '600 17px Arial';
    context.fillStyle = '#F2F2F4';
    context.fillText(fitText(row.team, teamWidth - 66), teamX + 52, y);

    columns.forEach((column, columnIndex) => {
      const value = column === 'Form' ? row.form : row[column];
      const center = left + rankWidth + teamWidth + statsWidth * (columnIndex + 0.5);
      context.textAlign = 'center';
      context.font = '600 16px Arial';
      context.fillStyle = column === 'Pts'
        ? '#7624D5'
        : column === 'GD' && Number(value) > 0
          ? '#19B982'
          : column === 'GD' && Number(value) < 0
            ? '#E23D44'
            : '#D8D8DC';
      context.fillText(fitText(value, statsWidth - 8), center, y);
    });
  });

  const footerY = firstRowY + rows.length * rowHeight + 20;
  context.textAlign = 'left';
  context.font = '600 13px Arial';
  context.fillStyle = '#7B7B83';
  context.fillText(`SEASON ${competition.season}  ·  GW ${competition.gameweek}`, left + 8, footerY);
  return canvas.toBuffer('image/png');
}

function fixturePostEmbeds(competition, league = null, selectedGameweek = null) {
  const teams = league?.teams || {};
  const fixtures = currentSeasonFixtures(competition)
    .filter((fixture) => !selectedGameweek || fixture.gameweek === selectedGameweek)
    .slice()
    .sort((a, b) => a.gameweek - b.gameweek);
  const rounds = new Map();
  for (const fixture of fixtures) {
    if (!rounds.has(fixture.gameweek)) rounds.set(fixture.gameweek, []);
    rounds.get(fixture.gameweek).push(fixture);
  }

  const embeds = [];
  let description = '';
  let embedColor = 0xB68D2C;
  for (const [gameweek, roundFixtures] of rounds) {
    const round = `**GAMEWEEK ${gameweek}**\n${roundFixtures
      .map((fixture) => `🏠 ${teamFixtureLabel(teams, fixture.home_team)} vs ${teamFixtureLabel(teams, fixture.away_team)}`)
      .join('\n')}`;
    if (description && description.length + round.length + 2 > 3800) {
      embeds.push(new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(`${competition.display_name} · Season ${competition.season}${selectedGameweek ? ` · GW ${selectedGameweek}` : ''}`)
        .setDescription(description)
        .setFooter({ text: `${selectedGameweek ? `Gameweek ${selectedGameweek} · ` : ''}${fixtures.length} fixtures · Randomized round-robin schedule` }));
      description = '';
    }
    if (!description) {
      const firstTeam = roundFixtures[0] && teams[roundFixtures[0].home_team];
      embedColor = firstTeam?.color ? colorNumber(firstTeam.color) : 0xB68D2C;
    }
    description = description ? `${description}\n\n${round}` : round;
  }
  if (description) {
    embeds.push(new EmbedBuilder()
      .setColor(embedColor)
      .setTitle(`${competition.display_name} · Season ${competition.season}${selectedGameweek ? ` · GW ${selectedGameweek}` : ''}`)
      .setDescription(description)
      .setFooter({ text: `${selectedGameweek ? `Gameweek ${selectedGameweek} · ` : ''}${fixtures.length} fixtures · Randomized round-robin schedule` }));
  }
  const batches = [];
  for (let index = 0; index < embeds.length; index += 10) {
    batches.push(embeds.slice(index, index + 10));
  }
  return batches;
}

function fixtureAddModal(guildId, competition) {
  return new ModalBuilder()
    .setCustomId(`leagueconfig:fixtures:add-modal:${guildId}:${competition.id}`)
    .setTitle('Add League Fixture')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('home_team')
          .setLabel('Home team (must be enrolled)')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(50)
          .setRequired(true),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('away_team')
          .setLabel('Away team (must be enrolled)')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(50)
          .setRequired(true),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('gameweek')
          .setLabel('Gameweek')
          .setPlaceholder('Example: 1')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(4)
          .setRequired(true),
      ),
    );
}

function competitionSubpageEmbed(guild, competitionId, subpage) {
  const league = store.read(guild.id).guilds[guild.id];
  const competition = store.competition(league, competitionId);
  const embed = new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(`${competition.display_name} · ${subpage === 'teams' ? 'Team Enrollment' : 'Discord Channels'}`)
    .setFooter({ text: `${guild.name} · Changes save automatically` });

  if (subpage === 'teams') {
    const enrolled = competition.enrolled_teams.length
      ? competition.enrolled_teams.map((name) => `• ${name}`).join('\n')
      : 'No teams enrolled yet.';
    embed
      .setDescription('Choose which registered teams participate in this competition.')
      .addFields(
        { name: `ENROLLED TEAMS (${competition.enrolled_teams.length})`, value: enrolled.slice(0, 1024) },
        { name: 'AVAILABLE TEAMS', value: `${Object.keys(league.teams).length} registered in this server. Select teams below to save enrollment.` },
      );
  } else {
    const channelName = (id) => id ? `<#${id}>` : 'Not set';
    embed
      .setDescription('Choose the server channels used for competition posts.')
      .addFields(
        { name: 'STANDINGS CHANNEL', value: channelName(competition.channels.standings) },
        { name: 'FIXTURES CHANNEL', value: channelName(competition.channels.fixtures) },
        { name: 'TOTW CHANNEL', value: channelName(competition.channels.totw) },
      );
  }
  return embed;
}

function sectionNavigationRow(sectionKey) {
  const sectionMenu = new StringSelectMenuBuilder()
    .setCustomId('leagueconfig:section')
    .setPlaceholder('Open another league area')
    .addOptions(CONFIG_SECTIONS.map((section) => ({
      label: section.label,
      description: section.description,
      value: section.key,
      default: section.key === sectionKey,
    })));
  return new ActionRowBuilder().addComponents(sectionMenu);
}

function competitionSelectRow(guild, sectionKey, selectedCompetitionId = null) {
  const competitions = store.read(guild.id).guilds[guild.id].competitions;
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`leagueconfig:${sectionKey}:select`)
    .setPlaceholder('Select a league or cup')
    .setMinValues(1)
    .setMaxValues(1);
  if (competitions.length) {
    menu.addOptions(competitions.slice(0, 25).map((competition) => ({
      label: competition.display_name.slice(0, 100),
      description: `${competition.type === 'league' ? 'League' : 'Cup'} · Season ${competition.season}`,
      value: competition.id,
      default: competition.id === selectedCompetitionId,
    })));
  } else {
    menu.addOptions({ label: 'No competitions yet', value: 'none', description: 'Create one with + New Competition', default: true });
  }
  return new ActionRowBuilder().addComponents(menu);
}

function overviewComponents(guild, selectedCompetitionId = null) {
  const league = store.read(guild.id).guilds[guild.id];
  const selected = league.competitions.find((item) => item.id === selectedCompetitionId)
    || league.competitions[0]
    || null;
  const controls = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`leagueconfig:overview:gameweek:${selected?.id || 'none'}:-1`)
      .setLabel(selected ? `Revert to GW ${Math.max(1, selected.gameweek - 1)}` : 'Revert Gameweek')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!selected || selected.gameweek <= 1),
    new ButtonBuilder()
      .setCustomId(`leagueconfig:overview:gameweek:${selected?.id || 'none'}:1`)
      .setLabel(selected ? `Advance to GW ${selected.gameweek + 1}` : 'Advance Gameweek')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(!selected),
    new ButtonBuilder()
      .setCustomId(`leagueconfig:overview:season:${selected?.id || 'none'}:-1`)
      .setLabel(selected ? `Revert to Season ${Math.max(1, selected.season - 1)}` : 'Revert Season')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!selected || selected.season <= 1),
    new ButtonBuilder()
      .setCustomId(`leagueconfig:overview:season:${selected?.id || 'none'}:1`)
      .setLabel(selected ? `Advance to Season ${selected.season + 1}` : 'Advance Season')
      .setStyle(ButtonStyle.Success)
      .setDisabled(!selected),
  );
  return [
    sectionNavigationRow('overview'),
    competitionSelectRow(guild, 'overview', selected?.id),
    controls,
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('leagueconfig:home').setLabel('Dashboard').setStyle(ButtonStyle.Secondary),
    ),
  ];
}

function fixturesComponents(guild, selectedCompetitionId = null, selectedGameweek = null) {
  const competitions = store.read(guild.id).guilds[guild.id].competitions;
  const selected = competitions.find((item) => item.id === selectedCompetitionId)
    || competitions.find((item) => item.type === 'league')
    || competitions[0]
    || null;
  const canGenerate = competitions.some((item) =>
    item.type === 'league'
    && item.enrolled_teams.length >= 2
    && currentSeasonFixtures(item).length === 0);
  const gameweeks = selected
    ? [...new Set(currentSeasonFixtures(selected).map((fixture) => fixture.gameweek))]
      .sort((a, b) => a - b)
    : [];
  const selectedWeek = gameweeks.includes(selectedGameweek)
    ? selectedGameweek
    : (gameweeks[0] || (selected?.type === 'league' && selected.enrolled_teams.length >= 2 ? 1 : null));
  const canPostSelected = selected
    && selected.type === 'league'
    && (selected.enrolled_teams.length >= 2 || currentSeasonFixtures(selected).length > 0);
  const gameweekMenu = new StringSelectMenuBuilder()
    .setCustomId(`leagueconfig:fixtures:gameweek-select:${selected?.id || 'none'}`)
    .setPlaceholder('Select a gameweek to post')
    .setMinValues(1)
    .setMaxValues(1);
  if (gameweeks.length) {
    gameweekMenu.addOptions(gameweeks.slice(0, 25).map((gameweek) => ({
      label: `Gameweek ${gameweek}`,
      value: String(gameweek),
      default: gameweek === selectedWeek,
    })));
  } else {
    gameweekMenu
      .addOptions({ label: 'No generated gameweeks', value: 'none', description: 'Generate the schedule first' })
      .setDisabled(true);
  }
  return [
    sectionNavigationRow('fixtures'),
    competitionSelectRow(guild, 'fixtures', selected?.id),
    new ActionRowBuilder().addComponents(gameweekMenu),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('leagueconfig:fixtures:generate-all')
        .setLabel('⚡ Generate Fixtures')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(!canGenerate),
      new ButtonBuilder()
        .setCustomId(`leagueconfig:fixtures:add:${selected?.id || 'none'}`)
        .setLabel('+ Add Fixture')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!selected || selected.type !== 'league'),
      new ButtonBuilder()
        .setCustomId(`leagueconfig:fixtures:post:${selected?.id || 'none'}:${selectedWeek || 'none'}`)
        .setLabel(selectedWeek ? `Post GW ${selectedWeek}` : 'Post Fixtures')
        .setStyle(ButtonStyle.Success)
        .setDisabled(!canPostSelected || !selectedWeek),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('leagueconfig:home')
        .setLabel('Dashboard')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

function standingsComponents(guild, selectedCompetitionId = null) {
  const competitions = store.read(guild.id).guilds[guild.id].competitions;
  const selected = competitions.find((item) => item.id === selectedCompetitionId)
    || competitions.find((item) => item.type === 'league')
    || competitions[0]
    || null;
  return [
    sectionNavigationRow('standings'),
    competitionSelectRow(guild, 'standings', selected?.id),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`leagueconfig:standings:post:${selected?.id || 'none'}`)
        .setLabel('Post Standings')
        .setStyle(ButtonStyle.Success)
        .setDisabled(!selected || selected.type !== 'league' || selected.enrolled_teams.length === 0),
      new ButtonBuilder()
        .setCustomId('leagueconfig:home')
        .setLabel('Dashboard')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

function competitionSettingsComponents(guild, selectedCompetitionId = null) {
  const league = store.read(guild.id).guilds[guild.id];
  const selected = league.competitions.find((item) => item.id === selectedCompetitionId)
    || league.competitions[0]
    || null;
  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('leagueconfig:competition:new').setLabel('+ New Competition').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`leagueconfig:competition:edit:${selected?.id || 'none'}`).setLabel('Edit Format').setStyle(ButtonStyle.Primary).setDisabled(!selected),
    new ButtonBuilder().setCustomId(`leagueconfig:competition:teams:${selected?.id || 'none'}`).setLabel('Team Enrollment').setStyle(ButtonStyle.Secondary).setDisabled(!selected),
    new ButtonBuilder().setCustomId(`leagueconfig:competition:channels:${selected?.id || 'none'}`).setLabel('Discord Channels').setStyle(ButtonStyle.Secondary).setDisabled(!selected),
    new ButtonBuilder().setCustomId(`leagueconfig:competition:columns:${selected?.id || 'none'}`).setLabel('Table Columns').setStyle(ButtonStyle.Secondary).setDisabled(!selected),
  );
  const rows = [
    sectionNavigationRow('comp_settings'),
    competitionSelectRow(guild, 'comp_settings', selected?.id),
    actions,
  ];
  if (selected) {
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`leagueconfig:competition:delete:${selected.id}`).setLabel('Delete Competition').setStyle(ButtonStyle.Danger),
    ));
  }
  rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('leagueconfig:home').setLabel('Dashboard').setStyle(ButtonStyle.Secondary),
  ));
  return rows;
}

function competitionFormModal(mode, guildId, competition = null) {
  const isEdit = mode === 'edit';
  const modal = new ModalBuilder()
    .setCustomId(`leagueconfig:competition:modal:${mode}:${guildId}:${competition?.id || 'new'}`)
    .setTitle(isEdit ? 'Edit Competition' : 'New Competition')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('display_name')
          .setLabel('Display name')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(50)
          .setRequired(true)
          .setValue(competition?.display_name || ''),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('type')
          .setLabel('Type: league or cup')
          .setPlaceholder('league or cup')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(10)
          .setRequired(true)
          .setValue(competition?.type || 'league'),
      ),
    );
  if (isEdit) {
    for (const [key, label] of [['win', 'Points for a win'], ['draw', 'Points for a draw'], ['loss', 'Points for a loss']]) {
      modal.addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId(`points_${key}`)
          .setLabel(label)
          .setStyle(TextInputStyle.Short)
          .setMaxLength(4)
          .setRequired(true)
          .setValue(String(competition.points[key])),
      ));
    }
  }
  return modal;
}

function teamEnrollmentComponents(guild, competition) {
  const league = store.read(guild.id).guilds[guild.id];
  const entries = Object.keys(league.teams).slice(0, 25);
  const teamSelect = new StringSelectMenuBuilder()
    .setCustomId(`leagueconfig:competition:enroll:${competition.id}`)
    .setPlaceholder(entries.length ? 'Choose teams enrolled in this competition' : 'Add teams in Teams before enrolling')
    .setMinValues(0)
    .setMaxValues(Math.max(1, entries.length));
  if (entries.length) {
    teamSelect.addOptions(entries.map((name) => ({
      label: name.slice(0, 100),
      value: name,
      default: competition.enrolled_teams.includes(name),
    })));
  } else {
    teamSelect.addOptions({ label: 'No teams available', value: 'none', default: true, description: 'Add teams first' });
    teamSelect.setDisabled(true);
  }
  return [
    sectionNavigationRow('comp_settings'),
    new ActionRowBuilder().addComponents(teamSelect),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('leagueconfig:add').setLabel('Add Team').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`leagueconfig:competition:channels:${competition.id}`).setLabel('Discord Channels').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('leagueconfig:comp_settings:back').setLabel('Back to Competition Settings').setStyle(ButtonStyle.Primary),
    ),
  ];
}

function channelSettingsComponents(competition) {
  const rows = [sectionNavigationRow('comp_settings')];
  for (const [key, label] of [['standings', 'Standings channel'], ['fixtures', 'Fixtures channel'], ['totw', 'TOTW channel']]) {
    const select = new ChannelSelectMenuBuilder()
      .setCustomId(`leagueconfig:competition:channel:${competition.id}:${key}`)
      .setPlaceholder(label)
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setMinValues(0)
      .setMaxValues(1);
    if (competition.channels[key]) select.setDefaultChannels(competition.channels[key]);
    rows.push(new ActionRowBuilder().addComponents(select));
  }
  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`leagueconfig:competition:teams:${competition.id}`).setLabel('Team Enrollment').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('leagueconfig:comp_settings:back').setLabel('Back to Competition Settings').setStyle(ButtonStyle.Primary),
  ));
  return rows;
}

function tableColumnsComponents(competition) {
  const columns = new StringSelectMenuBuilder()
    .setCustomId(`leagueconfig:competition:columns-select:${competition.id}`)
    .setPlaceholder('Choose standings table columns')
    .setMinValues(1)
    .setMaxValues(TABLE_COLUMNS.length)
    .addOptions(TABLE_COLUMNS.map((column) => ({
      label: `${column.key} · ${column.label}`,
      value: column.key,
      default: competition.columns.includes(column.key),
    })));
  return [
    sectionNavigationRow('comp_settings'),
    new ActionRowBuilder().addComponents(columns),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('leagueconfig:comp_settings:back').setLabel('Back to Competition Settings').setStyle(ButtonStyle.Primary),
    ),
  ];
}

function dashboardComponents() {
  const sectionMenu = new StringSelectMenuBuilder()
    .setCustomId('leagueconfig:section')
    .setPlaceholder('View a league section')
    .addOptions(CONFIG_SECTIONS.map((section) => ({
      label: section.label,
      description: section.description,
      value: section.key,
    })));
  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('leagueconfig:add').setLabel('Add Team').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('leagueconfig:edit').setLabel('Update Team').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('leagueconfig:features').setLabel('Toggle Features').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('leagueconfig:refresh').setLabel('Refresh').setStyle(ButtonStyle.Secondary),
  );
  return [new ActionRowBuilder().addComponents(sectionMenu), actions];
}

function featureComponents() {
  const featureMenu = new StringSelectMenuBuilder()
    .setCustomId('leagueconfig:toggle')
    .setPlaceholder('Select a feature to turn on or off')
    .addOptions(CONFIG_SECTIONS.filter((section) => section.key !== 'settings').map((section) => ({
      label: section.label,
      description: `${section.group} · toggle on/off`,
      value: section.key,
    })));
  const back = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('leagueconfig:home').setLabel('Back to Dashboard').setStyle(ButtonStyle.Secondary),
  );
  return [new ActionRowBuilder().addComponents(featureMenu), back];
}

function sectionPageComponents(guild, sectionKey, selectedCompetitionId = null) {
  if (sectionKey === 'overview') return overviewComponents(guild, selectedCompetitionId);
  if (sectionKey === 'fixtures') return fixturesComponents(guild, selectedCompetitionId);
  if (sectionKey === 'standings') return standingsComponents(guild, selectedCompetitionId);
  if (sectionKey === 'comp_settings') {
    return competitionSettingsComponents(guild, selectedCompetitionId);
  }
  if (sectionKey === 'stats_log') {
    const league = store.read(guild.id).guilds[guild.id];
    const selected = league.competitions.find((item) => item.id === selectedCompetitionId)
      || league.competitions[0]
      || null;
    return [
      sectionNavigationRow('stats_log'),
      competitionSelectRow(guild, 'stats_log', selected?.id),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('leagueconfig:home').setLabel('Dashboard').setStyle(ButtonStyle.Secondary),
      ),
    ];
  }
  if (sectionKey === 'teams') {
    return createTeamsPage(guild).components;
  }
  if (sectionKey === 'profiles') {
    return profileEditorComponents(guild);
  }
  if (sectionKey === 'settings') {
    const roleSelector = new RoleSelectMenuBuilder()
      .setCustomId('leagueconfig:settings:manager-role')
      .setPlaceholder('Choose the server manager role')
      .setMinValues(0)
      .setMaxValues(1);
    const managerRoleId = store.read(guild.id).guilds[guild.id].manager_role_id;
    if (managerRoleId) roleSelector.setDefaultRoles(managerRoleId);
    return [
      sectionNavigationRow('settings'),
      new ActionRowBuilder().addComponents(roleSelector),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('leagueconfig:home').setLabel('Dashboard').setStyle(ButtonStyle.Secondary),
      ),
    ];
  }
  const sectionMenu = new StringSelectMenuBuilder()
    .setCustomId('leagueconfig:section')
    .setPlaceholder('Open another league area')
    .addOptions(CONFIG_SECTIONS.map((section) => ({
      label: section.label,
      description: section.description,
      value: section.key,
      default: section.key === sectionKey,
    })));
  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('leagueconfig:home').setLabel('Dashboard').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('leagueconfig:features').setLabel('Toggle Features').setStyle(ButtonStyle.Secondary),
  );
  return [new ActionRowBuilder().addComponents(sectionMenu), actions];
}

const teamPageSessions = new Map();
const teamDeletionConfirmations = new Map();

function createTeamsPage(guild, filter = '', page = 0) {
  const sessionId = randomUUID().replaceAll('-', '').slice(0, 16);
  const league = store.read(guild.id).guilds[guild.id];
  const filteredCount = Object.entries(league.teams).filter(([name, team]) =>
    !filter
    || name.toLowerCase().includes(filter.toLowerCase())
    || team.manager_id.includes(filter)).length;
  const pageCount = Math.max(1, Math.ceil(filteredCount / 10));
  const currentPage = Math.min(Math.max(page, 0), pageCount - 1);
  teamPageSessions.set(sessionId, {
    guildId: guild.id,
    filter,
    page: currentPage,
  });
  const teamActions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`leagueconfig:teams:search:${sessionId}`).setLabel('Search Teams').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('leagueconfig:add').setLabel('Create Team').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('leagueconfig:edit').setLabel('Update Team').setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('leagueconfig:teams:delete')
      .setLabel('Delete Team')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(Object.keys(league.teams).length === 0),
    new ButtonBuilder().setCustomId('leagueconfig:teams:budget').setLabel('Init All Budgets').setStyle(ButtonStyle.Secondary),
  );
  const pageActions = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`leagueconfig:teams:page:${sessionId}:${currentPage - 1}`)
      .setLabel('Previous')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(currentPage === 0),
    new ButtonBuilder()
      .setCustomId(`leagueconfig:teams:page:${sessionId}:${currentPage + 1}`)
      .setLabel('Next')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(currentPage >= pageCount - 1),
    new ButtonBuilder()
      .setCustomId(`leagueconfig:teams:clear:${sessionId}`)
      .setLabel('Clear Search')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!filter),
    new ButtonBuilder()
      .setCustomId('leagueconfig:home')
      .setLabel('Dashboard')
      .setStyle(ButtonStyle.Secondary),
  );
  return {
    embed: teamsEmbed(guild, filter, currentPage),
    components: [sectionNavigationRow('teams'), teamActions, pageActions],
  };
}

function teamModal(mode, guildId, defaultBudget = 0) {
  const isEdit = mode === 'edit';
  const startingBudget = new TextInputBuilder()
    .setCustomId('balance')
    .setLabel(isEdit ? 'New balance (optional)' : 'Starting balance')
    .setPlaceholder(isEdit ? 'Leave blank to keep current balance' : 'Default budget for new teams')
    .setStyle(TextInputStyle.Short)
    .setRequired(!isEdit)
    .setMaxLength(15);
  if (!isEdit) startingBudget.setValue(String(defaultBudget));

  return new ModalBuilder()
    .setCustomId(`leagueconfig:modal:${mode}:${guildId}`)
    .setTitle(isEdit ? 'Update League Team' : 'Add League Team')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('team_name')
          .setLabel('Team name')
          .setPlaceholder('Example: Blue')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(50),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('manager_id')
          .setLabel(isEdit ? 'New manager Discord ID (optional)' : 'Manager Discord ID')
          .setPlaceholder(isEdit ? 'Leave blank to keep current manager' : 'Right-click manager → Copy User ID')
          .setStyle(TextInputStyle.Short)
          .setRequired(!isEdit)
          .setMaxLength(20),
      ),
      new ActionRowBuilder().addComponents(startingBudget),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('team_emoji')
          .setLabel('Server custom emoji (optional)')
          .setPlaceholder(isEdit ? 'Paste <:name:id>; none removes; blank keeps it' : 'Paste <:name:id> from this server')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(60),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('team_color')
          .setLabel('Team color (#RRGGBB or random)')
          .setPlaceholder(isEdit ? 'Leave blank to keep current color' : 'Example: #D00017 or random')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(16),
      ),
    );
}

function teamDeleteModal(guildId) {
  return new ModalBuilder()
    .setCustomId(`leagueconfig:teams:delete-modal:${guildId}`)
    .setTitle('Delete League Team')
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('team_name')
        .setLabel('Exact team name')
        .setPlaceholder('Enter the team name to delete')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(50),
    ));
}

function signingOfferEmbed(guild, offer) {
  const expiresAt = Math.floor(offer.expires_at / 1000);
  return new EmbedBuilder()
    .setColor(colorNumber(offer.team.color))
    .setTitle(`${offer.team.emoji ? `${offer.team.emoji} ` : ''}Signing offer`)
    .setDescription(
      `**${escapeMarkdown(offer.team_name)}** would like you to join their team.\n\n`
      + `**Manager:** <@${offer.manager_id}>\n`
      + `**Offer expires:** <t:${expiresAt}:R> (<t:${expiresAt}:F>)\n\n`
      + 'Choose below to accept or reject this offer.',
    )
    .setFooter({ text: `${guild.name} · Team signing` });
}

function signingOfferComponents(guildId, offerId, disabled = false) {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`signing-offer:${guildId}:${offerId}:accept`)
      .setLabel('Accept')
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`signing-offer:${guildId}:${offerId}:decline`)
      .setLabel('Reject')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabled),
  )];
}

function teamSearchModal(guildId, sessionId) {
  return new ModalBuilder()
    .setCustomId(`leagueconfig:teams:search-modal:${guildId}:${sessionId}`)
    .setTitle('Search Teams')
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('query')
        .setLabel('Team name or manager ID')
        .setPlaceholder('Enter a team name or Discord ID')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setMaxLength(50),
    ));
}

function teamBudgetModal(guildId) {
  return new ModalBuilder()
    .setCustomId(`leagueconfig:teams:budget-modal:${guildId}`)
    .setTitle('Initialize Team Budgets')
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('amount')
        .setLabel('Budget (overwrites all team budgets)')
        .setPlaceholder('Example: 2000000')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(15),
    ));
}

function requireOwner(interaction) {
  if (!interaction.inGuild()) {
    throw new BotError('This dashboard can only be used inside a server.');
  }
  if (interaction.user.id !== interaction.guild.ownerId) {
    throw new BotError('Only the server owner can use `/leagueconfig`.');
  }
}

function requireStatsEditor(interaction) {
  if (!interaction.inGuild() || !STATS_EDITOR_IDS.includes(interaction.user.id)) {
    throw new BotError('Only authorized stat editors can edit player stats.');
  }
}

function requireWelcomeManager(interaction) {
  if (!interaction.inGuild() || interaction.user.id !== WELCOME_MANAGER_ID) {
    throw new BotError('Only the authorized welcome manager can configure welcome messages.');
  }
}

function welcomeEmbed(member, logoUrl) {
  return new EmbedBuilder()
    .setColor(0xB68D2C)
    .setTitle(`${member.guild.name} Welcomes You!`)
    .setDescription(`Hello <@${member.id}>! Welcome to **${escapeMarkdown(member.guild.name)}**. We are now at **${member.guild.memberCount.toLocaleString('en-US')}** members!`)
    .setImage(logoUrl);
}

async function validateWelcomeChannel(guild, channel) {
  if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
    throw new BotError('Choose a server text or announcement channel for welcome messages.');
  }
  const botMember = guild.members.me || await guild.members.fetch(client.user.id);
  const permissions = channel.permissionsFor(botMember);
  if (!permissions?.has(PermissionFlagsBits.ViewChannel)
    || !permissions.has(PermissionFlagsBits.SendMessages)
    || !permissions.has(PermissionFlagsBits.EmbedLinks)) {
    throw new BotError(`The bot needs **View Channel**, **Send Messages**, and **Embed Links** in <#${channel.id}>.`);
  }
  return channel;
}

async function syncManagerRoles(guild) {
  const league = store.read(guild.id).guilds[guild.id];
  const managerIds = new Set(
    Object.values(league.teams).map((team) => String(team.manager_id)),
  );
  const roleIds = new Set([
    ...(league.manager_role_id ? [league.manager_role_id] : []),
    ...Object.keys(league.manager_role_assignments),
  ]);
  let botMember = guild.members.me;

  if ([...roleIds].some((roleId) => roleId === league.manager_role_id)) {
    botMember ||= await guild.members.fetch(client.user.id);
    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      throw new BotError('The bot needs the **Manage Roles** permission to assign the manager role.');
    }
  }

  const failures = [];
  for (const roleId of roleIds) {
    const isCurrentRole = roleId === league.manager_role_id;
    let role = guild.roles.cache.get(roleId);
    if (isCurrentRole) {
      role = await validateManagerRole(guild, roleId, botMember);
    } else {
      role = guild.roles.cache.get(roleId) || await guild.roles.fetch(roleId);
    }

    const assignedIds = new Set(league.manager_role_assignments[roleId] || []);
    const candidates = isCurrentRole
      ? new Set([...managerIds, ...assignedIds])
      : assignedIds;
    for (const userId of candidates) {
      const shouldHaveRole = isCurrentRole && managerIds.has(userId);
      try {
        const member = await guild.members.fetch(userId);
        const hasRole = member.roles.cache.has(roleId);
        if (shouldHaveRole && !hasRole) {
          await member.roles.add(roleId, 'Assign configured league manager role');
          store.trackManagerRoleAssignment(guild.id, roleId, userId, true);
          assignedIds.add(userId);
        } else if (!shouldHaveRole && assignedIds.has(userId)) {
          if (hasRole && role) {
            await member.roles.remove(roleId, 'User is no longer a league manager');
          }
          store.trackManagerRoleAssignment(guild.id, roleId, userId, false);
          assignedIds.delete(userId);
        }
      } catch (error) {
        if (error.code === 10007) {
          if (!shouldHaveRole && assignedIds.has(userId)) {
            store.trackManagerRoleAssignment(guild.id, roleId, userId, false);
            assignedIds.delete(userId);
          } else {
            failures.push(`Manager member ${userId} is not in this server.`);
          }
        } else {
          failures.push(`Could not sync manager role for member ${userId}: ${error.message}`);
        }
      }
    }
  }

  if (failures.length) {
    throw new BotError(failures.join('\n'));
  }
}

async function validateManagerRole(guild, roleId, botMember = guild.members.me) {
  const role = guild.roles.cache.get(roleId) || await guild.roles.fetch(roleId);
  if (!role) throw new BotError('The selected manager role no longer exists.');
  if (role.id === guild.id || role.managed) {
    throw new BotError('Choose a normal server role, not @everyone or an integration-managed role.');
  }
  botMember ||= await guild.members.fetch(client.user.id);
  if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
    throw new BotError('The bot needs the **Manage Roles** permission to assign the manager role.');
  }
  if (role.position >= botMember.roles.highest.position) {
    throw new BotError(`Move the bot's highest role above **${role.name}** so it can assign it.`);
  }
  return role;
}

async function createTeamRole(guild, teamName, color) {
  const botMember = guild.members.me || await guild.members.fetch(client.user.id);
  if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
    throw new BotError('The bot needs the **Manage Roles** permission to create team roles.');
  }
  try {
    return await guild.roles.create({
      name: teamName,
      color: colorNumber(color),
      reason: `Create team role for ${teamName}`,
    });
  } catch (error) {
    throw new BotError(`Could not create the **${escapeMarkdown(teamName)}** team role: ${error.message}`);
  }
}

async function validateFixturesChannel(guild, channelId) {
  if (!channelId) {
    throw new BotError('Choose a Fixtures channel in Comp Settings → Discord Channels first.');
  }
  const channel = guild.channels.cache.get(channelId)
    || await guild.channels.fetch(channelId);
  if (!channel?.isTextBased() || typeof channel.send !== 'function') {
    throw new BotError('The configured Fixtures channel is not a text channel.');
  }
  const botMember = guild.members.me || await guild.members.fetch(client.user.id);
  const permissions = channel.permissionsFor(botMember);
  if (!permissions?.has(PermissionFlagsBits.SendMessages)) {
    throw new BotError(`The bot needs **Send Messages** in <#${channelId}>.`);
  }
  if (!permissions.has(PermissionFlagsBits.EmbedLinks)) {
    throw new BotError(`The bot needs **Embed Links** in <#${channelId}> to post fixtures.`);
  }
  return channel;
}

async function validateStandingsChannel(guild, channelId) {
  if (!channelId) {
    throw new BotError('Choose a Standings channel in Comp Settings → Discord Channels first.');
  }
  const channel = guild.channels.cache.get(channelId)
    || await guild.channels.fetch(channelId);
  if (!channel?.isTextBased() || typeof channel.send !== 'function') {
    throw new BotError('The configured Standings channel is not a text channel.');
  }
  const botMember = guild.members.me || await guild.members.fetch(client.user.id);
  const permissions = channel.permissionsFor(botMember);
  if (!permissions?.has(PermissionFlagsBits.SendMessages)) {
    throw new BotError(`The bot needs **Send Messages** in <#${channelId}>.`);
  }
  if (!permissions.has(PermissionFlagsBits.EmbedLinks)) {
    throw new BotError(`The bot needs **Embed Links** in <#${channelId}> to post standings.`);
  }
  if (!permissions.has(PermissionFlagsBits.AttachFiles)) {
    throw new BotError(`The bot needs **Attach Files** in <#${channelId}> to post the standings graphic.`);
  }
  return channel;
}

const fixturePublishingGuilds = new Set();

async function generateAndPublishLeagueFixtures(guild) {
  if (fixturePublishingGuilds.has(guild.id)) {
    throw new BotError('Fixture generation is already running for this server.');
  }
  fixturePublishingGuilds.add(guild.id);
  try {
    return await publishLeagueFixtures(guild);
  } finally {
    fixturePublishingGuilds.delete(guild.id);
  }
}

async function publishLeagueFixtures(guild) {
  const league = store.read(guild.id).guilds[guild.id];
  const competitions = league.competitions.filter((item) => item.type === 'league');
  if (!competitions.length) {
    return ['No leagues are configured. Create a league in Comp Settings first.'];
  }

  const results = [];
  for (const configuredCompetition of competitions) {
    try {
      const competition = store.competition(league, configuredCompetition.id);
      if (competition.enrolled_teams.length < 2) {
        throw new BotError('Enroll at least two teams before generating fixtures.');
      }
      const existingFixtures = currentSeasonFixtures(competition);
      if (existingFixtures.length) {
        results.push(`• **${competition.display_name}**: ${existingFixtures.length} fixture(s) already generated for Season ${competition.season}.`);
        continue;
      }
      const fixtures = store.generateFixtures(guild.id, competition.id);
      results.push(`• **${competition.display_name}**: generated ${fixtures.length} fixture(s) across ${new Set(fixtures.map((fixture) => fixture.gameweek)).size} gameweek(s). Select a gameweek and use **Post GW** to publish one round.`);
    } catch (error) {
      results.push(`• **${configuredCompetition.display_name}**: ${error.message}`);
    }
  }
  return results;
}

async function publishCompetitionFixtures(guild, configuredCompetition, league, gameweek) {
  let competition = store.competition(league, configuredCompetition.id);
  if (competition.type !== 'league') {
    throw new BotError('Fixture generation and posting are available for leagues only.');
  }
  let fixtures = currentSeasonFixtures(competition);
  if (!fixtures.length && competition.enrolled_teams.length < 2) {
    throw new BotError('Enroll at least two teams in Comp Settings → Team Enrollment before generating fixtures.');
  }
  if (!fixtures.length) {
    store.generateFixtures(guild.id, competition.id);
    const updatedLeague = store.read(guild.id).guilds[guild.id];
    competition = store.competition(updatedLeague, competition.id);
    fixtures = currentSeasonFixtures(competition);
    league.teams = updatedLeague.teams;
  }

  if (!Number.isSafeInteger(gameweek) || gameweek < 1) {
    throw new BotError('Select a valid gameweek before posting fixtures.');
  }
  const gameweekFixtures = fixtures.filter((fixture) => fixture.gameweek === gameweek);
  if (!gameweekFixtures.length) {
    throw new BotError(`No fixtures are scheduled for Gameweek ${gameweek} in **${competition.display_name}**.`);
  }
  const channel = await validateFixturesChannel(guild, competition.channels.fixtures);
  const messages = fixturePostEmbeds(competition, league, gameweek);
  if (!messages.length) {
    throw new BotError(`There are no fixtures to post for Gameweek ${gameweek}.`);
  }
  const post = store.prepareGameweekFixturePost(
    guild.id,
    competition.id,
    competition.season,
    gameweek,
    channel.id,
    messages.length,
  );
  const existingMessageCount = post.message_ids.filter(Boolean).length;
  for (let index = 0; index < messages.length; index += 1) {
    const allowedRoles = [...new Set(messages[index]
      .flatMap((embed) => [...(embed.data.description || '').matchAll(/<@&(\d+)>/g)]
        .map((match) => match[1])))];
    const payload = {
      embeds: messages[index],
      allowedMentions: { parse: [], roles: allowedRoles },
    };
    const existingMessageId = post.message_ids[index];
    if (existingMessageId) {
      try {
        const existingMessage = await channel.messages.fetch(existingMessageId);
        await existingMessage.edit(payload);
        continue;
      } catch (error) {
        if (error.code !== 10008) throw error;
      }
    }
    const message = await channel.send(payload);
    store.recordGameweekFixturePostMessage(
      guild.id,
      competition.id,
      competition.season,
      gameweek,
      message.id,
      index,
    );
  }
  const verb = existingMessageCount ? 'updated' : 'posted';
  return `**${competition.display_name} · Gameweek ${gameweek}**: ${verb} ${gameweekFixtures.length} fixture(s) to <#${channel.id}>.`;
}

async function postSelectedCompetitionFixtures(guild, competitionId, gameweek = null) {
  if (fixturePublishingGuilds.has(guild.id)) {
    throw new BotError('Fixture generation or posting is already running for this server.');
  }
  fixturePublishingGuilds.add(guild.id);
  try {
    const league = store.read(guild.id).guilds[guild.id];
    const competition = store.competition(league, competitionId);
    const selectedGameweek = gameweek
      ?? [...new Set(currentSeasonFixtures(competition).map((fixture) => fixture.gameweek))]
        .sort((a, b) => a - b)[0]
      ?? 1;
    return await publishCompetitionFixtures(guild, competition, league, selectedGameweek);
  } finally {
    fixturePublishingGuilds.delete(guild.id);
  }
}

async function postCompetitionStandings(guild, competitionId) {
  const league = store.read(guild.id).guilds[guild.id];
  const competition = store.competition(league, competitionId);
  if (competition.type !== 'league') {
    throw new BotError('Standings can only be posted for leagues.');
  }
  if (!competition.enrolled_teams.length) {
    throw new BotError('Enroll at least one team before posting standings.');
  }
  const channel = await validateStandingsChannel(guild, competition.channels.standings);
  const image = new AttachmentBuilder(standingsImage(competition, league), {
    name: 'standings.png',
  });
  const channelUrl = (channelId) => `https://discord.com/channels/${guild.id}/${channelId}`;
  const linkButtons = [];
  if (competition.channels.fixtures) {
    linkButtons.push(new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel('View Fixtures')
      .setEmoji('📅')
      .setURL(channelUrl(competition.channels.fixtures)));
  }
  linkButtons.push(new ButtonBuilder()
    .setStyle(ButtonStyle.Link)
    .setLabel('Standings')
    .setEmoji('📊')
    .setURL(channelUrl(channel.id)));
  const payload = {
    embeds: [standingsEmbed(guild, competition.id, true).setImage('attachment://standings.png')],
    files: [image],
    components: [new ActionRowBuilder().addComponents(linkButtons)],
    allowedMentions: { parse: [] },
  };
  const existing = store.standingsPost(guild.id, competition.id, competition.season);
  if (existing?.channel_id === channel.id) {
    try {
      const message = await channel.messages.fetch(existing.message_id);
      await message.edit(payload);
      return `Standings for **${competition.display_name}** were updated in <#${channel.id}>.`;
    } catch (error) {
      if (error.code !== 10008) throw error;
    }
  }

  const message = await channel.send(payload);
  store.recordStandingsPost(
    guild.id,
    competition.id,
    competition.season,
    channel.id,
    message.id,
  );
  return `Standings for **${competition.display_name}** were posted to <#${channel.id}>.`;
}

function interactionErrorDetails(error) {
  const details = [];
  const visit = (value, prefix = '', depth = 0) => {
    if (!value || depth > 12) return;
    if (typeof value === 'string') {
      details.push(prefix ? `${prefix}: ${value}` : value);
      return;
    }
    if (value instanceof Error) {
      if (value.message && value.message !== 'Received one or more errors') {
        details.push(prefix ? `${prefix}: ${value.message}` : value.message);
      }
      if (Array.isArray(value.errors)) {
        for (const [index, entry] of value.errors.entries()) {
          if (Array.isArray(entry) && entry.length === 2) {
            visit(entry[1], prefix ? `${prefix}.${String(entry[0])}` : String(entry[0]), depth + 1);
          } else {
            visit(entry, prefix ? `${prefix}[${index}]` : `[${index}]`, depth + 1);
          }
        }
      }
      if (value.rawError?.errors) {
        visit(value.rawError.errors, prefix, depth + 1);
      }
      if (value.cause) visit(value.cause, prefix, depth + 1);
      return;
    }
    if (typeof value === 'object') {
      for (const [key, nested] of Object.entries(value)) {
        visit(nested, prefix ? `${prefix}.${key}` : key, depth + 1);
      }
    }
  };
  visit(error);
  return [...new Set(details)].join('\n') || 'No additional error details were provided.';
}

async function respondError(interaction, error) {
  const code = error?.code ? ` (${error.code})` : '';
  const details = interactionErrorDetails(error);
  const message = error instanceof BotError
    ? details
    : `The operation failed unexpectedly${code}: ${details}`;
  if (!(error instanceof BotError)) {
    console.error(
      `Unexpected interaction failure (${interaction.customId || interaction.commandName || 'unknown interaction'}):`,
      error,
    );
  }
  const response = { content: message.slice(0, 1900), ephemeral: true };
  if (interaction.replied || interaction.deferred) {
    await interaction.followUp(response);
  } else {
    await interaction.reply(response);
  }
}

function requireGuildMember(interaction, user) {
  if (!interaction.inGuild()) {
    throw new BotError('This command can only be used in a server.');
  }
  const member = interaction.options.getMember('player');
  if (!member || member.id !== user.id) {
    throw new BotError('That player must be a member of this server.');
  }
  return member;
}

client.on('interactionCreate', async (interaction) => {
  try {
    if (
      interaction.isButton()
      && interaction.customId.startsWith('signing-offer:')
    ) {
      if (interaction.inGuild()) {
        throw new BotError('Signing offer buttons can only be used from the direct message.');
      }
      const [, guildId, offerId, action] = interaction.customId.split(':');
      if (!['accept', 'decline'].includes(action)) {
        throw new BotError('That signing offer action is not supported.');
      }
      const guild = client.guilds.cache.get(guildId);
      if (!guild) {
        throw new BotError('This server is no longer available to the bot.');
      }
      if (action === 'accept') {
        try {
          await guild.members.fetch(interaction.user.id);
        } catch (error) {
          if (error.code === 10007) {
            throw new BotError('You must remain in the server to accept a signing offer.');
          }
          throw error;
        }
      }
      const result = store.resolveSigningOffer(
        guildId,
        offerId,
        interaction.user.id,
        action === 'accept',
      );
      const message = {
        accepted: `✅ You accepted the offer from **${escapeMarkdown(result.teamName)}**.`,
        declined: `❌ You rejected the offer from **${escapeMarkdown(result.teamName)}**.`,
        expired: `⌛ The offer from **${escapeMarkdown(result.teamName)}** has expired.`,
        cancelled: `The offer from **${escapeMarkdown(result.teamName)}** was cancelled because the team manager changed or the team no longer exists.`,
        already_signed: `The offer was cancelled because you are already on a team.`,
        delivery_failed: 'This signing offer could not be delivered.',
      }[result.status];
      await interaction.update({
        content: message,
        components: [],
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (
      interaction.isButton()
      || interaction.isStringSelectMenu()
      || interaction.isChannelSelectMenu()
      || interaction.isRoleSelectMenu()
      || interaction.isUserSelectMenu()
    ) {
      if (!interaction.customId.startsWith('leagueconfig:')) return;
      requireOwner(interaction);
      store.ensureGuild(interaction.guildId);

      if (interaction.customId === 'leagueconfig:section') {
        const [sectionKey] = interaction.values;
        await interaction.update({
          embeds: [sectionEmbed(interaction.guild, sectionKey)],
          components: sectionPageComponents(interaction.guild, sectionKey),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:fixtures:select') {
        const competitionId = interaction.values[0] === 'none'
          ? null
          : interaction.values[0];
        const selected = competitionId
          ? store.competition(store.read(interaction.guildId).guilds[interaction.guildId], competitionId)
          : null;
        const firstGameweek = selected
          ? [...new Set(currentSeasonFixtures(selected).map((fixture) => fixture.gameweek))]
            .sort((a, b) => a - b)[0]
          : null;
        await interaction.update({
          embeds: [fixturesEmbed(interaction.guild, competitionId, firstGameweek)],
          components: fixturesComponents(interaction.guild, competitionId, firstGameweek),
          content: null,
        });
      } else if (interaction.customId.startsWith('leagueconfig:fixtures:gameweek-select:')) {
        const gameweek = Number(interaction.values[0]);
        const competitionId = interaction.customId.split(':')[3];
        if (!competitionId || !Number.isSafeInteger(gameweek) || gameweek < 1) {
          throw new BotError('Select a league and a valid gameweek.');
        }
        await interaction.update({
          embeds: [fixturesEmbed(interaction.guild, competitionId, gameweek)],
          components: fixturesComponents(interaction.guild, competitionId, gameweek),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:standings:select') {
        const competitionId = interaction.values[0] === 'none'
          ? null
          : interaction.values[0];
        await interaction.update({
          embeds: [standingsEmbed(interaction.guild, competitionId)],
          components: standingsComponents(interaction.guild, competitionId),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:fixtures:generate-all') {
        await interaction.deferReply({ ephemeral: true });
        const results = await generateAndPublishLeagueFixtures(interaction.guild);
        const league = store.read(interaction.guildId).guilds[interaction.guildId];
        const selected = league.competitions.find((item) => item.type === 'league')
          || league.competitions[0]
          || null;
        const resultText = results.join('\n');
        await interaction.editReply({
          embeds: [fixturesEmbed(interaction.guild, selected?.id, 1)],
          components: fixturesComponents(interaction.guild, selected?.id, 1),
          content: resultText.length > 1800
            ? `${resultText.slice(0, 1790)}\n…`
            : resultText,
        });
      } else if (interaction.customId.startsWith('leagueconfig:fixtures:post:')) {
        const [, , , competitionId, gameweekValue] = interaction.customId.split(':');
        if (competitionId === 'none') {
          throw new BotError('Select a league before posting fixtures.');
        }
        const gameweek = Number(gameweekValue);
        if (!Number.isSafeInteger(gameweek) || gameweek < 1) {
          throw new BotError('Select a gameweek before posting fixtures.');
        }
        await interaction.deferReply({ ephemeral: true });
        const result = await postSelectedCompetitionFixtures(interaction.guild, competitionId, gameweek);
        await interaction.editReply({
          embeds: [fixturesEmbed(interaction.guild, competitionId, gameweek)],
          components: fixturesComponents(interaction.guild, competitionId, gameweek),
          content: result,
        });
      } else if (interaction.customId.startsWith('leagueconfig:standings:post:')) {
        const competitionId = interaction.customId.split(':')[3];
        if (competitionId === 'none') {
          throw new BotError('Select a league before posting standings.');
        }
        await interaction.deferReply({ ephemeral: true });
        const result = await postCompetitionStandings(interaction.guild, competitionId);
        await interaction.editReply({
          embeds: [standingsEmbed(interaction.guild, competitionId)],
          components: standingsComponents(interaction.guild, competitionId),
          content: result,
        });
      } else if (interaction.customId.startsWith('leagueconfig:fixtures:add:')) {
        const competitionId = interaction.customId.split(':')[3];
        if (competitionId === 'none') {
          throw new BotError('Create a league before adding a fixture.');
        }
        const competition = store.competition(
          store.read(interaction.guildId).guilds[interaction.guildId],
          competitionId,
        );
        if (competition.type !== 'league') {
          throw new BotError('Manual fixtures are only available for leagues.');
        }
        await interaction.showModal(fixtureAddModal(interaction.guildId, competition));
      } else if (interaction.customId === 'leagueconfig:profiles:player') {
        const userId = interaction.values[0];
        let member;
        try {
          member = await interaction.guild.members.fetch(userId);
        } catch (error) {
          if (error.code === 10007) {
            throw new BotError('Choose a member who is still in this server.');
          }
          throw error;
        }
        await interaction.update({
          embeds: [profileEditorEmbed(interaction.guild, member)],
          components: profileEditorComponents(interaction.guild, member.id),
          content: null,
        });
      } else if (interaction.customId.startsWith('leagueconfig:profiles:details:')) {
        const userId = interaction.customId.split(':')[3];
        if (userId === 'none') throw new BotError('Choose a server member first.');
        await interaction.showModal(profileDetailsModal(interaction.guildId, userId));
      } else if (interaction.customId.startsWith('leagueconfig:profiles:stats:')) {
        requireStatsEditor(interaction);
        const userId = interaction.customId.split(':')[3];
        if (userId === 'none') throw new BotError('Choose a server member first.');
        await interaction.showModal(profileStatsModal(interaction.guildId, userId));
      } else if (interaction.customId.startsWith('leagueconfig:profiles:money:')) {
        const userId = interaction.customId.split(':')[3];
        if (userId === 'none') throw new BotError('Choose a server member first.');
        await interaction.showModal(profileMoneyModal(interaction.guildId, userId));
      } else if (interaction.customId === 'leagueconfig:settings:manager-role') {
        const role = interaction.roles.first() || null;
        if (role) await validateManagerRole(interaction.guild, role.id);
        store.setManagerRole(interaction.guildId, role?.id || null);
        try {
          await syncManagerRoles(interaction.guild);
        } catch (error) {
          throw new BotError(
            `Manager role setting saved, but role sync did not finish. ${error.message}`,
          );
        }
        const status = role
          ? `Manager role set to <@&${role.id}>. Current team managers were synced.`
          : 'Manager role cleared. Roles previously assigned by the bot were removed from former managers.';
        await interaction.update({
          embeds: [settingsEmbed(interaction.guild)],
          components: sectionPageComponents(interaction.guild, 'settings'),
          content: status,
        });
      } else if (interaction.customId === 'leagueconfig:overview:select') {
        const competitionId = interaction.values[0] === 'none' ? null : interaction.values[0];
        await interaction.update({
          embeds: [overviewEmbed(interaction.guild, competitionId)],
          components: overviewComponents(interaction.guild, competitionId),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:stats_log:select') {
        const competitionId = interaction.values[0] === 'none' ? null : interaction.values[0];
        await interaction.update({
          embeds: [statsLogEmbed(interaction.guild, competitionId)],
          components: sectionPageComponents(interaction.guild, 'stats_log', competitionId),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:comp_settings:select') {
        const competitionId = interaction.values[0] === 'none' ? null : interaction.values[0];
        await interaction.update({
          embeds: [competitionSettingsEmbed(interaction.guild, competitionId)],
          components: competitionSettingsComponents(interaction.guild, competitionId),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:comp_settings:back') {
        await interaction.update({
          embeds: [competitionSettingsEmbed(interaction.guild)],
          components: competitionSettingsComponents(interaction.guild),
          content: null,
        });
      } else if (interaction.customId.startsWith('leagueconfig:overview:gameweek:')) {
        const [, , , competitionId, amount] = interaction.customId.split(':');
        const competition = store.changeCounter(
          interaction.guildId,
          competitionId,
          'gameweek',
          Number(amount),
        );
        await interaction.update({
          embeds: [overviewEmbed(interaction.guild, competition.id)],
          components: overviewComponents(interaction.guild, competition.id),
          content: null,
        });
      } else if (interaction.customId.startsWith('leagueconfig:overview:season:')) {
        const [, , , competitionId, amount] = interaction.customId.split(':');
        const competition = store.changeCounter(
          interaction.guildId,
          competitionId,
          'season',
          Number(amount),
        );
        await interaction.update({
          embeds: [overviewEmbed(interaction.guild, competition.id)],
          components: overviewComponents(interaction.guild, competition.id),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:competition:new') {
        await interaction.showModal(competitionFormModal('create', interaction.guildId));
      } else if (interaction.customId.startsWith('leagueconfig:competition:edit:')) {
        const competitionId = interaction.customId.split(':')[3];
        const league = store.read(interaction.guildId).guilds[interaction.guildId];
        const competition = store.competition(league, competitionId);
        await interaction.showModal(
          competitionFormModal('edit', interaction.guildId, competition),
        );
      } else if (interaction.customId.startsWith('leagueconfig:competition:delete-confirm:')) {
        const competitionId = interaction.customId.split(':')[3];
        const competitionName = store.deleteCompetition(interaction.guildId, competitionId);
        await interaction.update({
          embeds: [competitionSettingsEmbed(interaction.guild)],
          components: competitionSettingsComponents(interaction.guild),
          content: `**${competitionName}** and its configuration were deleted.`,
        });
      } else if (interaction.customId.startsWith('leagueconfig:competition:delete-cancel:')) {
        await interaction.update({
          embeds: [competitionSettingsEmbed(interaction.guild)],
          components: competitionSettingsComponents(interaction.guild),
          content: 'Competition was not deleted.',
        });
      } else if (interaction.customId.startsWith('leagueconfig:competition:delete:')) {
        const competitionId = interaction.customId.split(':')[3];
        const competition = store.competition(
          store.read(interaction.guildId).guilds[interaction.guildId],
          competitionId,
        );
        const confirmation = new EmbedBuilder()
          .setColor(0xB68D2C)
          .setTitle('Delete Competition?')
          .setDescription(`This permanently deletes **${competition.display_name}** and its configuration. This cannot be undone.`);
        await interaction.update({
          embeds: [confirmation],
          components: [new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`leagueconfig:competition:delete-confirm:${competitionId}`)
              .setLabel('Delete Competition')
              .setStyle(ButtonStyle.Danger),
            new ButtonBuilder()
              .setCustomId(`leagueconfig:competition:delete-cancel:${competitionId}`)
              .setLabel('Cancel')
              .setStyle(ButtonStyle.Secondary),
          )],
          content: null,
        });
      } else if (interaction.customId.startsWith('leagueconfig:competition:teams:')) {
        const competitionId = interaction.customId.split(':')[3];
        const competition = store.competition(
          store.read(interaction.guildId).guilds[interaction.guildId],
          competitionId,
        );
        await interaction.update({
          embeds: [competitionSubpageEmbed(interaction.guild, competitionId, 'teams')],
          components: teamEnrollmentComponents(interaction.guild, competition),
          content: null,
        });
      } else if (interaction.customId.startsWith('leagueconfig:competition:channels:')) {
        const competitionId = interaction.customId.split(':')[3];
        const competition = store.competition(
          store.read(interaction.guildId).guilds[interaction.guildId],
          competitionId,
        );
        await interaction.update({
          embeds: [competitionSubpageEmbed(interaction.guild, competitionId, 'channels')],
          components: channelSettingsComponents(competition),
          content: null,
        });
      } else if (interaction.customId.startsWith('leagueconfig:competition:columns:')) {
        const competitionId = interaction.customId.split(':')[3];
        const competition = store.competition(
          store.read(interaction.guildId).guilds[interaction.guildId],
          competitionId,
        );
        await interaction.update({
          embeds: [competitionSettingsEmbed(interaction.guild, competitionId)],
          components: tableColumnsComponents(competition),
          content: 'Choose which columns appear in this competition standings table.',
        });
      } else if (interaction.customId.startsWith('leagueconfig:competition:columns-select:')) {
        const competitionId = interaction.customId.split(':')[3];
        const competition = store.setCompetitionColumns(
          interaction.guildId,
          competitionId,
          interaction.values,
        );
        await interaction.update({
          embeds: [competitionSettingsEmbed(interaction.guild, competitionId)],
          components: tableColumnsComponents(competition),
          content: 'Standings table columns saved.',
        });
      } else if (interaction.customId.startsWith('leagueconfig:competition:enroll:')) {
        const competitionId = interaction.customId.split(':')[3];
        const names = interaction.values.filter((value) => value !== 'none');
        const competition = store.setCompetitionTeams(
          interaction.guildId,
          competitionId,
          names,
        );
        await interaction.update({
          embeds: [competitionSubpageEmbed(interaction.guild, competitionId, 'teams')],
          components: teamEnrollmentComponents(interaction.guild, competition),
          content: 'Team enrollment saved.',
        });
      } else if (interaction.customId.startsWith('leagueconfig:competition:channel:')) {
        const [, , , competitionId, channelKey] = interaction.customId.split(':');
        const channelId = interaction.values[0] || null;
        const competition = store.setCompetitionChannel(
          interaction.guildId,
          competitionId,
          channelKey,
          channelId,
        );
        await interaction.update({
          embeds: [competitionSubpageEmbed(interaction.guild, competitionId, 'channels')],
          components: channelSettingsComponents(competition),
          content: 'Channel setting saved.',
        });
      } else if (interaction.customId.startsWith('leagueconfig:teams:search:')) {
        const sessionId = interaction.customId.split(':')[3];
        const session = teamPageSessions.get(sessionId);
        if (!session || session.guildId !== interaction.guildId) {
          throw new BotError('This Teams page expired. Open Teams from `/leagueconfig` and try again.');
        }
        await interaction.showModal(teamSearchModal(interaction.guildId, sessionId));
      } else if (interaction.customId.startsWith('leagueconfig:teams:page:')) {
        const [, , , sessionId, requestedPage] = interaction.customId.split(':');
        const session = teamPageSessions.get(sessionId);
        if (!session || session.guildId !== interaction.guildId) {
          throw new BotError('This Teams page expired. Open Teams from `/leagueconfig` and try again.');
        }
        teamPageSessions.delete(sessionId);
        const page = createTeamsPage(interaction.guild, session.filter, Number(requestedPage));
        await interaction.update({
          embeds: [page.embed],
          components: page.components,
          content: null,
        });
      } else if (interaction.customId.startsWith('leagueconfig:teams:clear:')) {
        const sessionId = interaction.customId.split(':')[3];
        const session = teamPageSessions.get(sessionId);
        if (!session || session.guildId !== interaction.guildId) {
          throw new BotError('This Teams page expired. Open Teams from `/leagueconfig` and try again.');
        }
        teamPageSessions.delete(sessionId);
        const page = createTeamsPage(interaction.guild);
        await interaction.update({
          embeds: [page.embed],
          components: page.components,
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:teams:delete') {
        await interaction.showModal(teamDeleteModal(interaction.guildId));
      } else if (
        interaction.customId.startsWith('leagueconfig:teams:delete-cancel:')
        || interaction.customId.startsWith('leagueconfig:teams:delete-confirm:')
      ) {
        const [action, confirmationId] = interaction.customId.split(':').slice(3);
        const confirmation = teamDeletionConfirmations.get(confirmationId);
        if (!confirmation || confirmation.guildId !== interaction.guildId) {
          throw new BotError('This team deletion confirmation expired. Start again from the Teams page.');
        }
        teamDeletionConfirmations.delete(confirmationId);
        if (action === 'delete-cancel') {
          const page = createTeamsPage(interaction.guild);
          await interaction.update({
            embeds: [page.embed],
            components: page.components,
            content: 'Team deletion cancelled.',
          });
          return;
        }

        await interaction.deferReply({ ephemeral: true });
        const league = store.read(interaction.guildId).guilds[interaction.guildId];
        const [teamName, team] = store.findTeam(league, confirmation.teamName);
        const roleId = team.role_id;
        if (roleId) {
          const duplicateRole = Object.entries(league.teams).some(
            ([otherName, otherTeam]) => otherName !== teamName && otherTeam.role_id === roleId,
          );
          if (duplicateRole) {
            throw new BotError(`Team **${escapeMarkdown(teamName)}** shares its Discord role with another team; the role was not deleted.`);
          }
          let role;
          try {
            role = interaction.guild.roles.cache.get(roleId)
              || await interaction.guild.roles.fetch(roleId);
          } catch (error) {
            if (error.code !== 10011) throw error;
          }
          if (role) {
            try {
              await role.delete(`Delete team ${teamName}`);
            } catch (error) {
              throw new BotError(`Team **${escapeMarkdown(teamName)}** was not deleted because its role could not be removed: ${error.message}`);
            }
          }
        }
        try {
          store.deleteTeam(interaction.guildId, teamName);
        } catch (error) {
          throw new BotError(`The team role was removed, but **${escapeMarkdown(teamName)}** could not be deleted from league data: ${error.message}`);
        }
        try {
          await syncManagerRoles(interaction.guild);
        } catch (error) {
          throw new BotError(`Team **${escapeMarkdown(teamName)}** was deleted, but manager-role sync did not finish: ${error.message}`);
        }
        const page = createTeamsPage(interaction.guild);
        await interaction.editReply({
          embeds: [page.embed],
          components: page.components,
          content: `Team **${escapeMarkdown(teamName)}** was deleted. Its linked Discord role and league fixtures were removed.`,
        });
      } else if (interaction.customId === 'leagueconfig:teams:budget') {
        await interaction.showModal(teamBudgetModal(interaction.guildId));
      } else if (interaction.customId === 'leagueconfig:refresh') {
        await interaction.update({
          embeds: [configEmbed(interaction.guild)],
          components: dashboardComponents(),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:features') {
        await interaction.update({
          embeds: [configEmbed(interaction.guild)],
          components: featureComponents(),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:home') {
        await interaction.update({
          embeds: [configEmbed(interaction.guild)],
          components: dashboardComponents(),
          content: null,
        });
      } else if (interaction.customId === 'leagueconfig:toggle') {
        const [feature] = interaction.values;
        const enabled = store.toggleFeature(interaction.guildId, feature);
        const section = CONFIG_SECTIONS.find((item) => item.key === feature);
        await interaction.update({
          embeds: [sectionEmbed(interaction.guild, feature)],
          components: sectionPageComponents(interaction.guild, feature),
          content: `**${section.label}** is now **${enabled ? 'enabled' : 'disabled'}**.`,
        });
      } else if (interaction.customId === 'leagueconfig:add') {
        const league = store.read(interaction.guildId).guilds[interaction.guildId];
        await interaction.showModal(
          teamModal('add', interaction.guildId, league.default_team_budget),
        );
      } else if (interaction.customId === 'leagueconfig:edit') {
        await interaction.showModal(teamModal('edit', interaction.guildId));
      }
      return;
    }

    if (
      interaction.isModalSubmit()
      && interaction.customId.startsWith('leagueconfig:fixtures:add-modal:')
    ) {
      requireOwner(interaction);
      const [, , , guildId, competitionId] = interaction.customId.split(':');
      if (interaction.guildId !== guildId) {
        throw new BotError('This fixture form is for a different server.');
      }
      const league = store.read(guildId).guilds[guildId];
      const competition = store.competition(league, competitionId);
      const channel = await validateFixturesChannel(
        interaction.guild,
        competition.channels.fixtures,
      );
      const gameweekInput = interaction.fields.getTextInputValue('gameweek').trim();
      if (!/^\d+$/.test(gameweekInput)) {
        throw new BotError('Gameweek must be a whole number from 1 to 1000.');
      }
      const fixture = store.addFixture(
        guildId,
        competitionId,
        interaction.fields.getTextInputValue('home_team'),
        interaction.fields.getTextInputValue('away_team'),
        Number(gameweekInput),
      );
      await interaction.deferReply({ ephemeral: true });
      let postingResult;
      try {
        postingResult = await postSelectedCompetitionFixtures(
          interaction.guild,
          competitionId,
          fixture.gameweek,
        );
      } catch (error) {
        throw new BotError(`Fixture was saved, but could not be posted to <#${channel.id}>: ${error.message}`);
      }
      await interaction.editReply({
        embeds: [fixturesEmbed(interaction.guild, competitionId, fixture.gameweek)],
        components: fixturesComponents(interaction.guild, competitionId, fixture.gameweek),
        content: `Gameweek ${fixture.gameweek}: **${fixture.home_team}** vs **${fixture.away_team}** was added. ${postingResult}`,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (
      interaction.isModalSubmit()
      && interaction.customId.startsWith('leagueconfig:profiles:money-modal:')
    ) {
      requireOwner(interaction);
      const [, , , guildId, userId] = interaction.customId.split(':');
      if (interaction.guildId !== guildId) {
        throw new BotError('This money form is for a different server.');
      }
      let member;
      try {
        member = await interaction.guild.members.fetch(userId);
      } catch (error) {
        if (error.code === 10007) {
          throw new BotError('That player is no longer a member of this server.');
        }
        throw error;
      }
      const amountInput = interaction.fields.getTextInputValue('amount').trim();
      const amount = parseProfileValue(amountInput);
      if (amount <= 0) {
        throw new BotError('Enter an amount greater than zero.');
      }
      const result = store.addProfileValue(guildId, userId, amount);
      await interaction.reply({
        embeds: [profileEditorEmbed(interaction.guild, member)],
        components: profileEditorComponents(interaction.guild, member.id),
        content: `Added **$${result.amount.toLocaleString('en-US')}** to ${member}’s value. New value: **${result.profile.value}**.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (
      interaction.isModalSubmit()
      && interaction.customId.startsWith('leagueconfig:profiles:modal:')
    ) {
      const [, , , mode, guildId, userId] = interaction.customId.split(':');
      if (
        interaction.guildId !== guildId
        || !['details', 'stats', 'stats-only'].includes(mode)
      ) {
        throw new BotError('This profile form is for a different server.');
      }
      if (mode === 'details') requireOwner(interaction);
      else {
        requireStatsEditor(interaction);
        if (mode === 'stats') requireOwner(interaction);
        store.featureEnabled(guildId, 'profiles');
      }

      let member;
      try {
        member = await interaction.guild.members.fetch(userId);
      } catch (error) {
        if (error.code === 10007) {
          throw new BotError('That player is no longer a member of this server.');
        }
        throw error;
      }

      const keys = mode === 'details'
        ? ['position', 'value', 'leaderboard_rank']
        : [...PROFILE_STAT_KEYS, ...(mode === 'stats' ? ['banner_url'] : [])];
      const updates = {};
      for (const key of keys) {
        const input = interaction.fields.getTextInputValue(key).trim();
        updates[key] = input || PROFILE_DEFAULTS[key];
      }

      const numericKeys = mode === 'details' ? [] : PROFILE_STAT_KEYS;
      for (const key of numericKeys) {
        if (!/^\d+$/.test(updates[key]) || !Number.isSafeInteger(Number(updates[key]))) {
          throw new BotError(`${key.replaceAll('_', ' ')} must be a whole number equal to or greater than zero.`);
        }
      }
      if (updates.banner_url) {
        let bannerUrl;
        try {
          bannerUrl = new URL(updates.banner_url);
        } catch {
          throw new BotError('Enter a valid HTTPS or HTTP image URL for the profile banner.');
        }
        if (!['https:', 'http:'].includes(bannerUrl.protocol)) {
          throw new BotError('The profile banner URL must start with HTTPS or HTTP.');
        }
      }

      const previousValue = parseProfileValue(store.profile(guildId, userId).value);
      const savedProfile = store.updateProfile(guildId, userId, updates);
      const valueIncrease = parseProfileValue(savedProfile.value) - previousValue;
      await interaction.reply({
        embeds: [profileEditorEmbed(interaction.guild, member)],
        components: mode === 'stats-only' ? [] : profileEditorComponents(interaction.guild, member.id),
        content: mode === 'details'
          ? `Profile details for ${member} saved.`
          : `Current stats for ${member} saved.${valueIncrease > 0
            ? ` Player value increased by **$${valueIncrease.toLocaleString('en-US')}**.`
            : ''}`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (
      interaction.isModalSubmit()
      && interaction.customId.startsWith('leagueconfig:teams:delete-modal:')
    ) {
      requireOwner(interaction);
      const guildId = interaction.customId.split(':')[3];
      if (interaction.guildId !== guildId) {
        throw new BotError('This team deletion form is for a different server.');
      }
      const requestedName = interaction.fields.getTextInputValue('team_name').trim();
      const [teamName, team] = store.findTeam(
        store.read(guildId).guilds[guildId],
        requestedName,
      );
      const confirmationId = randomUUID().replaceAll('-', '').slice(0, 16);
      teamDeletionConfirmations.set(confirmationId, { guildId, teamName });
      const confirmationEmbed = new EmbedBuilder()
        .setColor(0xD00017)
        .setTitle('Delete Team?')
        .setDescription(
          `This permanently deletes **${escapeMarkdown(teamName)}**, removes it from competitions and fixtures, and frees its players.`
          + (team.role_id ? '\nThe linked Discord team role will also be deleted.' : '\nThis team has no linked Discord role.'),
        );
      await interaction.reply({
        embeds: [confirmationEmbed],
        components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`leagueconfig:teams:delete-confirm:${confirmationId}`)
            .setLabel('Delete Team')
            .setStyle(ButtonStyle.Danger),
          new ButtonBuilder()
            .setCustomId(`leagueconfig:teams:delete-cancel:${confirmationId}`)
            .setLabel('Cancel')
            .setStyle(ButtonStyle.Secondary),
        )],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (
      interaction.isModalSubmit()
      && interaction.customId.startsWith('leagueconfig:teams:search-modal:')
    ) {
      requireOwner(interaction);
      const [, , , guildId, sessionId] = interaction.customId.split(':');
      if (interaction.guildId !== guildId || !teamPageSessions.has(sessionId)) {
        throw new BotError('This Teams search expired. Open Teams from `/leagueconfig` and try again.');
      }
      const filter = interaction.fields.getTextInputValue('query').trim();
      teamPageSessions.delete(sessionId);
      const page = createTeamsPage(interaction.guild, filter);
      await interaction.reply({
        embeds: [page.embed],
        components: page.components,
        ephemeral: true,
      });
      return;
    }

    if (
      interaction.isModalSubmit()
      && interaction.customId.startsWith('leagueconfig:teams:budget-modal:')
    ) {
      requireOwner(interaction);
      const guildId = interaction.customId.split(':')[3];
      if (interaction.guildId !== guildId) {
        throw new BotError('This budget form is for a different server.');
      }
      const amountInput = interaction.fields.getTextInputValue('amount').trim();
      const amount = Number(amountInput);
      if (!/^\d+$/.test(amountInput) || !Number.isSafeInteger(amount)) {
        throw new BotError('Enter a whole number for the starting budget.');
      }
      const updatedTeams = store.initializeTeamBudgets(guildId, amount);
      const page = createTeamsPage(interaction.guild);
      await interaction.reply({
        content: `Default budget set to **${amount.toLocaleString()}**. Initialized ${updatedTeams} existing team(s) to that amount.`,
        embeds: [page.embed],
        components: page.components,
        ephemeral: true,
      });
      return;
    }

    if (
      interaction.isModalSubmit()
      && interaction.customId.startsWith('leagueconfig:competition:modal:')
    ) {
      requireOwner(interaction);
      const [, , , mode, guildId, competitionId] = interaction.customId.split(':');
      if (interaction.guildId !== guildId || !['create', 'edit'].includes(mode)) {
        throw new BotError('This competition form is for a different server.');
      }
      const name = interaction.fields.getTextInputValue('display_name').trim();
      const type = interaction.fields.getTextInputValue('type').trim().toLowerCase();
      if (!name) throw new BotError('Enter a competition display name.');
      if (!['league', 'cup'].includes(type)) {
        throw new BotError('Competition type must be `league` or `cup`.');
      }

      let competition;
      if (mode === 'create') {
        competition = store.addCompetition(guildId, name, type);
      } else {
        const points = {};
        for (const key of ['win', 'draw', 'loss']) {
          const value = Number(interaction.fields.getTextInputValue(`points_${key}`).trim());
          if (!Number.isSafeInteger(value) || value < 0 || value > 1000) {
            throw new BotError('Points must be whole numbers from 0 to 1000.');
          }
          points[key] = value;
        }
        competition = store.updateCompetition(guildId, competitionId, {
          display_name: name,
          type,
          points,
        });
      }
      await interaction.reply({
        embeds: [competitionSettingsEmbed(interaction.guild, competition.id)],
        components: competitionSettingsComponents(interaction.guild, competition.id),
        ephemeral: true,
        content: mode === 'create'
          ? `**${competition.display_name}** ${type} created.`
          : `**${competition.display_name}** settings saved.`,
      });
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith('leagueconfig:modal:')) {
      requireOwner(interaction);
      const [, , mode, guildId] = interaction.customId.split(':');
      if (interaction.guildId !== guildId || !['add', 'edit'].includes(mode)) {
        throw new BotError('This team form is for a different server.');
      }

      const teamName = interaction.fields.getTextInputValue('team_name').trim();
      const managerInput = interaction.fields.getTextInputValue('manager_id').trim();
      const balanceInput = interaction.fields.getTextInputValue('balance').trim();
      const emojiInput = interaction.fields.getTextInputValue('team_emoji').trim();
      const colorInput = interaction.fields.getTextInputValue('team_color').trim();
      const managerId = managerInput || null;
      const balance = balanceInput ? Number(balanceInput) : null;
      let emoji = null;
      let color = null;
      if (!teamName) throw new BotError('Enter a team name.');
      if (managerId && !/^\d{17,20}$/.test(managerId)) {
        throw new BotError('Enter a valid Discord user ID (17–20 digits).');
      }
      if (balanceInput && (!Number.isSafeInteger(balance) || balance < 0)) {
        throw new BotError('Balance must be a whole number equal to or greater than zero.');
      }
      if (emojiInput) {
        emoji = emojiInput.toLowerCase() === 'none'
          ? ''
          : teamEmojiMarkup(emojiInput, interaction.guild);
      }
      if (colorInput) {
        color = colorInput.toLowerCase() === 'random'
          ? randomTeamColor()
          : colorInput.toUpperCase();
        if (!/^#[0-9A-F]{6}$/.test(color)) {
          throw new BotError('Enter a team color as `#RRGGBB` or use `random`.');
        }
      }
      if (mode === 'add' && (!managerId || balance === null)) {
        throw new BotError('A manager ID and starting balance are required.');
      }
      if (managerId) {
        try {
          await interaction.guild.members.fetch(managerId);
        } catch (error) {
          if (error.code === 10007) {
            throw new BotError('The selected manager must be a member of this server.');
          }
          throw error;
        }
      }

      if (mode === 'add') {
        if (store.teamNameExists(guildId, teamName)) {
          throw new BotError(`A team named '${teamName}' already exists.`);
        }
        const teamColor = color || '#D00017';
        const teamRole = await createTeamRole(interaction.guild, teamName, teamColor);
        try {
          store.addTeam(
            guildId,
            teamName,
            managerId,
            balance,
            emoji || '',
            teamColor,
            teamRole.id,
          );
        } catch (error) {
          try {
            await teamRole.delete('Remove team role because team creation failed');
          } catch (cleanupError) {
            throw new BotError(
              `Team creation failed: ${error.message}. The role <@&${teamRole.id}> could not be removed: ${cleanupError.message}`,
            );
          }
          throw error;
        }
      } else {
        const canonicalName = store.updateTeam(guildId, teamName, managerId, balance, emoji, color);
        if (color) {
          const league = store.read(guildId).guilds[guildId];
          const team = league.teams[canonicalName];
          if (team.role_id) {
            const role = interaction.guild.roles.cache.get(team.role_id)
              || await interaction.guild.roles.fetch(team.role_id);
            if (!role) {
              throw new BotError(`Team was updated, but its linked role for **${escapeMarkdown(canonicalName)}** no longer exists.`);
            }
            await role.setColor(colorNumber(color), `Update team color for ${canonicalName}`);
          }
        }
      }
      try {
        await syncManagerRoles(interaction.guild);
      } catch (error) {
        throw new BotError(`Team saved, but manager-role sync did not finish. ${error.message}`);
      }
      const page = createTeamsPage(interaction.guild);
      await interaction.reply({
        embeds: [page.embed],
        components: page.components,
        ephemeral: true,
        content: mode === 'add'
          ? `Team **${teamName}** and its Discord role were created.`
          : `Team **${teamName}** updated.`,
      });
      return;
    }

    if (!interaction.isChatInputCommand()) return;
    if (!interaction.inGuild()) {
      throw new BotError('League commands can only be used inside a server.');
    }
    store.ensureGuild(interaction.guildId);

    switch (interaction.commandName) {
      case 'leagueconfig': {
        requireOwner(interaction);
        await interaction.reply({
          embeds: [configEmbed(interaction.guild)],
          components: dashboardComponents(),
          ephemeral: true,
        });
        break;
      }
      case 'profile': {
        store.featureEnabled(interaction.guildId, 'profiles');
        const player = requireGuildMember(interaction, interaction.options.getUser('player'));
        await interaction.reply({
          embeds: [playerProfileEmbed(interaction.guild, player)],
          allowedMentions: { parse: [] },
        });
        break;
      }
      case 'leaderboard': {
        store.featureEnabled(interaction.guildId, 'profiles');
        await interaction.reply({
          embeds: [leaderboardEmbed(interaction.guild)],
          allowedMentions: { parse: [] },
        });
        break;
      }
      case 'edit-stats': {
        requireStatsEditor(interaction);
        store.featureEnabled(interaction.guildId, 'profiles');
        const player = requireGuildMember(interaction, interaction.options.getUser('player'));
        await interaction.showModal(profileStatsModal(interaction.guildId, player.id, true));
        break;
      }
      case 'welcome': {
        requireWelcomeManager(interaction);
        const channel = interaction.options.getChannel('channel', true);
        await validateWelcomeChannel(interaction.guild, channel);
        store.setWelcome(interaction.guildId, channel.id, interaction.options.getString('logo', true).trim());
        await interaction.reply({
          content: `Welcome messages are now configured for <#${channel.id}>. Enable the Server Members Intent in the Discord Developer Portal.`,
          ephemeral: true,
        });
        break;
      }
      case 'add-result': {
        requireOwner(interaction);
        store.featureEnabled(interaction.guildId, 'stats_log');
        const messageId = interaction.options.getString('message_id').trim();
        const competitionName = interaction.options.getString('competition_name').trim();
        const competition = store.addResult(
          interaction.guildId,
          messageId,
          competitionName,
          interaction.user.id,
        );
        await interaction.reply({
          content: `Message ID \`${messageId}\` was added to **${competition.display_name}** in Stats Log.`,
          ephemeral: true,
        });
        break;
      }
      case 'sign': {
        store.featureEnabled(interaction.guildId, 'teams');
        store.featureEnabled(interaction.guildId, 'signings');
        const player = requireGuildMember(interaction, interaction.options.getUser('player'));
        const offer = store.createSigningOffer(
          interaction.guildId,
          interaction.user.id,
          player.id,
          interaction.options.getString('team'),
        );
        try {
          await player.send({
            embeds: [signingOfferEmbed(interaction.guild, offer)],
            components: signingOfferComponents(interaction.guildId, offer.id),
            allowedMentions: { parse: [] },
          });
        } catch (error) {
          store.setSigningOfferDeliveryFailed(interaction.guildId, offer.id);
          if (error.code === 50007) {
            throw new BotError('The signing offer was not sent because the player has direct messages turned off for this server.');
          }
          throw new BotError(`The signing offer could not be delivered: ${error.message}`);
        }
        await interaction.reply({
          content: `A five-hour signing offer was sent to **${player.user.tag}** by DM. The player joins **${escapeMarkdown(offer.team_name)}** only if they accept.`,
          ephemeral: true,
        });
        break;
      }
      case 'request-release': {
        store.featureEnabled(interaction.guildId, 'teams');
        store.featureEnabled(interaction.guildId, 'signings');
        const [teamName, managerId] = store.requestRelease(interaction.guildId, interaction.user.id);
        await interaction.reply({
          content: `Your release request has been sent to **${teamName}**'s manager <@${managerId}>.`,
          allowedMentions: { users: [managerId] },
        });
        break;
      }
      case 'release': {
        store.featureEnabled(interaction.guildId, 'teams');
        store.featureEnabled(interaction.guildId, 'signings');
        const player = requireGuildMember(interaction, interaction.options.getUser('player'));
        const teamName = store.release(interaction.guildId, interaction.user.id, player.id);
        await interaction.reply(`${player} has been released from **${teamName}**.`);
        break;
      }
      case 'loan': {
        store.featureEnabled(interaction.guildId, 'teams');
        store.featureEnabled(interaction.guildId, 'loans');
        const player = requireGuildMember(interaction, interaction.options.getUser('player'));
        const [sourceName, destinationName] = store.movePlayer(
          interaction.guildId,
          interaction.user.id,
          player.id,
          interaction.options.getString('team'),
        );
        await interaction.reply(
          `<@${player.id}> has been loaned from **${sourceName}** to **${destinationName}**. They remain there until manually moved.`,
        );
        break;
      }
      case 'transfer': {
        store.featureEnabled(interaction.guildId, 'teams');
        store.featureEnabled(interaction.guildId, 'transfers');
        const player = requireGuildMember(interaction, interaction.options.getUser('player'));
        const fee = interaction.options.getInteger('fee');
        const [sourceName, destinationName] = store.transfer(
          interaction.guildId,
          interaction.user.id,
          player.id,
          interaction.options.getString('team'),
          fee,
        );
        await interaction.reply(
          `<@${player.id}> has transferred from **${sourceName}** to **${destinationName}** for **${fee}**.`,
        );
        break;
      }
      default:
        throw new BotError('Unknown command.');
    }
  } catch (error) {
    await respondError(interaction, error);
  }
});

client.on('guildMemberAdd', async (member) => {
  try {
    const welcome = store.read(member.guild.id).guilds[member.guild.id].welcome;
    if (!welcome) return;
    const channel = member.guild.channels.cache.get(welcome.channel_id)
      || await member.guild.channels.fetch(welcome.channel_id);
    await validateWelcomeChannel(member.guild, channel);
    await channel.send({
      embeds: [welcomeEmbed(member, welcome.logo_url)],
      allowedMentions: { users: [member.id] },
    });
  } catch (error) {
    console.error(`Could not send welcome message in ${member.guild.name} (${member.guild.id}):`, error);
  }
});

client.on('guildCreate', (guild) => {
  try {
    store.ensureGuild(guild.id);
    console.log(`Initialized league settings for ${guild.name} (${guild.id}).`);
  } catch (error) {
    console.error(`Could not initialize league settings for ${guild.name}:`, error);
  }
});

client.once('clientReady', async () => {
  try {
    for (const guild of client.guilds.cache.values()) {
      store.ensureGuild(guild.id);
    }
    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
    console.log(`Logged in as ${client.user.tag}; slash commands synced.`);
  } catch (error) {
    console.error('Could not register slash commands:', error);
    process.exitCode = 1;
    await client.destroy();
  }
});

async function main() {
  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    throw new Error('Set the DISCORD_TOKEN environment variable before starting the bot.');
  }
  await client.login(token);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Could not start the bot:', error);
    process.exitCode = 1;
  });
}

module.exports = {
  BotError,
  CONFIG_SECTIONS,
  DEFAULT_FEATURES,
  PROFILE_DEFAULTS,
  PROFILE_POINT_WEIGHTS,
  PROFILE_TIERS,
  LeagueStore,
  client,
  generateRoundRobinFixtures,
  currentSeasonFixtures,
  fixturePostEmbeds,
  standingsImage,
  standingsEmbed,
  generateAndPublishLeagueFixtures,
  postSelectedCompetitionFixtures,
  postCompetitionStandings,
  interactionErrorDetails,
  commands,
  dashboardComponents,
  featureComponents,
  overviewEmbed,
  overviewComponents,
  statsLogEmbed,
  competitionSettingsEmbed,
  competitionSettingsComponents,
  competitionFormModal,
  teamEnrollmentComponents,
  channelSettingsComponents,
  tableColumnsComponents,
  sectionEmbed,
  sectionPageComponents,
  fixturesEmbed,
  fixturesComponents,
  standingsEmbed,
  standingsComponents,
  calculateStandings,
  fixtureAddModal,
  settingsEmbed,
  playerProfileEmbed,
  leaderboardEmbed,
  profileEditorEmbed,
  profileEditorComponents,
  profileDetailsModal,
  profileStatsModal,
  profileMoneyModal,
  syncManagerRoles,
  validateManagerRole,
  createTeamRole,
  teamModal,
  teamDeleteModal,
  teamBudgetModal,
  teamSearchModal,
  teamsEmbed,
  createTeamsPage,
  randomTeamColor,
  signingOfferEmbed,
  signingOfferComponents,
};
