# LeagueCore Bot

A Discord slash-command bot that stores team rosters, release requests, and
balances in a local JSON file.

## Setup

1. Install Node.js 18 or newer.
2. Install dependencies with `npm install`.
3. In PowerShell, set the bot token and start the bot:

   ```powershell
   $env:DISCORD_TOKEN = "paste-your-bot-token-here"
   npm start
   ```

   Keep the token private. This environment variable lasts for the current
   terminal session.
   Invite the bot to your server with the `bot` and `applications.commands`
   scopes.
   For automatic welcome messages, enable **Server Members Intent** on the
   application's Bot page in the Discord Developer Portal, then restart the bot.
4. In each server, the server owner runs `/leagueconfig` to add teams, assign
   managers by Discord user ID, set starting balances, and turn features on or
   off. The bot initializes separate league data when it joins each server.
   Data is saved automatically to `data.json`; set `LEAGUE_DATA_FILE` to use a
   different JSON file.

## Commands

- `/sign player team` — The named team's manager sends a five-hour signing
  offer to a server member who is not already on a team. The player joins only
  after accepting the buttons in their DM. The player must allow DMs from the
  server to receive the offer.
- `/request-release` — A player on a team submits a pending release request.
- `/release player` — The player's current team manager releases them.
- `/loan player team` — The player's current team manager moves them to the
  destination team. They stay there until manually moved again.
- `/transfer player team fee` — The player's current team manager transfers
  them. The destination team pays the fee to the current team and must have
  enough balance.
- `/leagueconfig` — Server-owner-only dashboard for teams, managers, balances,
  section status, and feature toggles.
- `/profile player` — Publicly show any member's profile, including their
  position, team, progression, and current stats.
- `/leaderboard` — Publicly show the top 10 profiled players, ranked by profile
  points. Points use the existing goal, assist, and clean-sheet weights.
- `/edit-stats player` — An authorized stat editor updates a member's goals,
  assists, and clean sheets. The editor ID list is `STATS_EDITOR_IDS` near the
  top of `bot.js`; add more Discord user IDs as quoted strings, separated by
  commas, then restart the bot. Only IDs on that list can edit stats, even
  through the owner's dashboard.
- `/welcome channel logo` — User `1330349371820081253` sets the channel and a
  permanent HTTPS image URL for automatic welcome messages. Each new member
  is mentioned in an embed showing the server name and member count. Run the
  command again to change the channel or logo. The bot needs View Channel,
  Send Messages, and Embed Links in that channel. If a welcome fails after
  setup, the error is logged in the bot's terminal.
- `/add-result message_id competition_name` — Server owner adds a Discord
  message ID to the selected competition's Stats Log. The competition name must
  match a league or cup configured in Comp Settings. This logs the message ID;
  it does not fetch or parse the message contents. Enable Discord Developer
  Mode, then right-click the result message and choose **Copy Message ID**.

The destination team for `/loan` and `/transfer` is entered by name. Team names
are matched without regard to capitalization.

The dashboard follows the Competitions and Transfers sections shown in the
example. Selecting a section opens its own gold-accented embed page with
navigation controls. The Teams page shows configured teams and offers
add/update controls. Feature toggles for teams, signings, loans, transfers,
and profiles control the corresponding bot commands. Other unfinished areas
remain informational placeholders.

The Overview page shows competition, gameweek, fixture, and team counts, with
controls to advance or revert a competition's gameweek and season. Comp Settings
lets the server owner create leagues and cups, set the display name and league
points, choose standings columns, enroll registered teams, and select standings,
fixtures, and TOTW channels. Competition configuration is saved automatically.
Deleting a competition requires confirmation.

The **Fixtures** area can add an individual fixture or generate a randomized
single round-robin schedule for every configured league. First, enroll at least
two teams in each league under **Comp Settings → Team Enrollment**. Each pair
of enrolled teams plays once, teams are randomized into the schedule, and byes
are handled for leagues with an odd number of teams. Generated schedules are
posted to each league's configured Fixtures channel. The bot needs permission
to send messages and embeds there. The schedule is saved before posting, so a
missing channel or posting-permission issue will not discard it; after fixing
the channel settings or permissions, the schedule remains available to post.
Generate Fixtures creates the schedules but does not publish them. In Fixtures,
select a league, choose a gameweek, and press **Post GW** to publish only that
round. Each gameweek post is tracked separately and can be updated by posting
that gameweek again. This is a local scheduling algorithm and does not send
league data to an external AI service. Fixture posts mention each team's
generated Discord role, or show the team's configured emoji and name when no
role is linked.

The **Standings** page shows a dark, graphic league table inspired by the
reference layout, with rank badges, team-color initials, aligned stat columns,
and green/red goal-difference values. **Post Standings** sends the graphic to
the configured Standings channel with links to the Fixtures and Standings
channels; the bot needs **Attach Files** permission there. Pressing it again
updates the existing post for that season instead of creating duplicates.
League statistics are calculated from completed fixtures that contain home
and away scores. The current fixture tools create schedules but do not enter
match scores, so standings remain at zero until score data is available.

Stats Log is available from the dashboard's Competitions menu. Select a
competition to view its latest logged result-message IDs. The server owner can
add entries with `/add-result`; the message ID is stored with its competition,
submitter, and submission time.

The Teams area includes a searchable, paginated team list showing each team's
emoji, manager, roster count, budget, and color. **Create Team** asks for a team
name, manager Discord ID, starting budget, an optional custom emoji from the
server (paste its raw `<:name:id>` form), and an optional color. **Update Team**
can change those settings; leave optional fields blank to keep their current
values, or enter `none` to remove a team emoji. Enter a color as `#RRGGBB` or
`random` for a random solid color. Creating a team also creates a matching
Discord role using that color; the bot needs **Manage Roles** permission.
Fixture announcements mention those team roles and use a team color for the
embed accent.
Discord embeds support only one solid accent color at a time.
**Init All Budgets** sets the default budget for future teams and updates every
existing team's balance to the entered amount.
Use **Delete Team** and confirm the exact team name to remove a team, its linked
Discord role, its competition enrollments, and its scheduled fixtures. The
team's players become free agents.

The **Settings** area lets the server owner select a server role for team
managers. The bot assigns it when a manager is added to a team and removes only
the role assignments it made when that person no longer manages any team. The
bot needs **Manage Roles**, and its highest role must be above the selected
manager role.

The **Edit Profile** area lets the server owner update a member's position,
value, and leaderboard rank. Only authorized stat editors can update goals,
assists, and goalkeeper and defender clean sheets; they can use `/edit-stats`.
An owner who is also an authorized editor can use the dashboard's stats form,
which also edits the optional banner image URL. Profile points and tier are
calculated automatically: goals are worth 10 points, assists 9, goalkeeper
clean sheets 24, and defender clean sheets 20. Tiers are Bronze (0–74), Silver
(75–174), Gold (175–299), Elite (300–599), Platinum (600–799), Champion
(800–999), and Unreal (1000+). Each newly added goal, assist, or clean sheet
also adds a fixed amount to the player's dollar value: $100,000 per goal,
$50,000 per assist, and $75,000 per goalkeeper or defender clean sheet.
Decreases or re-entering corrected stats do not remove or duplicate previous
rewards. Existing profile rewards are migrated to these fixed amounts. A
member's avatar and current team are shown automatically by `/profile`. Use
**Add Money** in the Edit Profile area to add a dollar amount to a player's
current value without changing their stat rewards. `/leaderboard` ranks players
by their calculated profile points.
