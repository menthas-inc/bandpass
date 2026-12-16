// The v14 tables of Android's Room schema (android/app/schemas/dev.bandpass.data.Db/14.json), which are iOS's version 1. Never a column for a URL, a cookie, a crumb, a token or a password (SchemaTest).

enum Schema {
    /// `user_version` n is the database after `steps[0..<n]`: iOS starts at the tables Android ended on, so its first step is all of them.
    static let steps: [[String]] = [[
        "CREATE TABLE `feed_item` (`key` TEXT NOT NULL, `type` TEXT NOT NULL, `itemId` INTEGER NOT NULL, `bandId` INTEGER NOT NULL, `albumId` INTEGER NOT NULL, `title` TEXT NOT NULL, `artist` TEXT NOT NULL, `artId` INTEGER NOT NULL, `featuredTrackId` INTEGER NOT NULL, `price` REAL NOT NULL, `currency` TEXT NOT NULL, `purchasable` INTEGER NOT NULL, `preorder` INTEGER NOT NULL, `supporters` INTEGER NOT NULL, `streamableTracks` INTEGER NOT NULL, `newestStoryDate` INTEGER NOT NULL, `kinds` TEXT NOT NULL, `fans` TEXT NOT NULL, `thumbs` TEXT NOT NULL, `enriched` INTEGER NOT NULL, `attempts` INTEGER NOT NULL, `storyFans` TEXT NOT NULL DEFAULT '', PRIMARY KEY(`key`))",
        "CREATE INDEX `index_feed_item_newestStoryDate` ON `feed_item` (`newestStoryDate`)",
        "CREATE TABLE `feed_story` (`storyKey` TEXT NOT NULL, `itemKey` TEXT NOT NULL, `date` INTEGER NOT NULL, PRIMARY KEY(`storyKey`))",
        "CREATE INDEX `index_feed_story_itemKey` ON `feed_story` (`itemKey`)",
        "CREATE TABLE `feed_run` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `newest` INTEGER NOT NULL, `oldest` INTEGER NOT NULL)",
        "CREATE TABLE `release` (`key` TEXT NOT NULL, `projection` TEXT NOT NULL, `fetchedAt` INTEGER NOT NULL, PRIMARY KEY(`key`))",
        "CREATE TABLE `buyers` (`key` TEXT NOT NULL, `fanIds` TEXT NOT NULL, `complete` INTEGER NOT NULL, `fetchedAt` INTEGER NOT NULL, PRIMARY KEY(`key`))",
        "CREATE TABLE `heard` (`key` TEXT NOT NULL, `at` INTEGER NOT NULL, PRIMARY KEY(`key`))",
        "CREATE TABLE `plays` (`trackId` INTEGER NOT NULL, `count` INTEGER NOT NULL, PRIMARY KEY(`trackId`))",
        "CREATE TABLE `queue` (`id` INTEGER NOT NULL, `state` TEXT NOT NULL, PRIMARY KEY(`id`))",
        "CREATE TABLE `mine` (`key` TEXT NOT NULL, `owned` INTEGER NOT NULL, `bandId` INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(`key`))",
        "CREATE TABLE `pacing` (`id` INTEGER NOT NULL, `hourKey` INTEGER NOT NULL, `hourCount` INTEGER NOT NULL, `dayKey` INTEGER NOT NULL, `dayCount` INTEGER NOT NULL, `pausedUntil` INTEGER NOT NULL, `limited` INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(`id`))",
        "CREATE TABLE `fan` (`fanId` INTEGER NOT NULL, `name` TEXT NOT NULL, `imageId` INTEGER NOT NULL, PRIMARY KEY(`fanId`))",
        "CREATE TABLE `collection` (`list` TEXT NOT NULL, `key` TEXT NOT NULL, `type` TEXT NOT NULL, `itemId` INTEGER NOT NULL, `bandId` INTEGER NOT NULL, `albumId` INTEGER NOT NULL, `artId` INTEGER NOT NULL, `featuredTrackId` INTEGER NOT NULL, `title` TEXT NOT NULL, `artist` TEXT NOT NULL, `supporters` INTEGER NOT NULL, `purchasable` INTEGER NOT NULL, `preorder` INTEGER NOT NULL, `trackCount` INTEGER NOT NULL, `price` REAL NOT NULL, `currency` TEXT NOT NULL, `added` INTEGER NOT NULL, `position` INTEGER NOT NULL, `fetchedAt` INTEGER NOT NULL, `kind` TEXT NOT NULL DEFAULT '', `hidden` INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(`list`, `key`))",
        "CREATE INDEX `index_collection_list_position` ON `collection` (`list`, `position`)",
        "CREATE TABLE `collection_read` (`list` TEXT NOT NULL, `complete` INTEGER NOT NULL, `readAt` INTEGER NOT NULL, `wholeAt` INTEGER NOT NULL DEFAULT 0, `cursor` TEXT, `wholeStart` INTEGER NOT NULL DEFAULT 0, `done` INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(`list`))",
        "CREATE TABLE `following_band` (`bandId` INTEGER NOT NULL, `name` TEXT NOT NULL, `imageId` INTEGER NOT NULL, `followedAt` INTEGER NOT NULL, `position` INTEGER NOT NULL, PRIMARY KEY(`bandId`))",
        "CREATE TABLE `band` (`bandId` INTEGER NOT NULL, `projection` TEXT NOT NULL, `fetchedAt` INTEGER NOT NULL, PRIMARY KEY(`bandId`))",
        "CREATE TABLE `playlist` (`id` TEXT NOT NULL, `name` TEXT NOT NULL, `createdAt` INTEGER NOT NULL, `updatedAt` INTEGER NOT NULL, `lastAddedAt` INTEGER NOT NULL, `rank` INTEGER, `deleted` INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(`id`))",
        "CREATE TABLE `playlist_track` (`playlistId` TEXT NOT NULL, `trackId` INTEGER NOT NULL, `bandId` INTEGER NOT NULL, `type` TEXT NOT NULL, `tralbumId` INTEGER NOT NULL, `title` TEXT NOT NULL, `artist` TEXT NOT NULL, `album` TEXT NOT NULL, `artId` INTEGER NOT NULL, `position` INTEGER NOT NULL, `addedAt` INTEGER NOT NULL, `removed` INTEGER NOT NULL DEFAULT 0, `changedAt` INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(`playlistId`, `trackId`))",
        "CREATE INDEX `index_playlist_track_trackId` ON `playlist_track` (`trackId`)",
        "CREATE TABLE `listen` (`key` TEXT NOT NULL, `at` INTEGER NOT NULL, `seconds` INTEGER NOT NULL, `outcome` TEXT NOT NULL, `origin` TEXT, `album` TEXT, `duration` INTEGER, PRIMARY KEY(`key`, `at`))",
        "CREATE TABLE `rec` (`rank` INTEGER NOT NULL, `albumId` INTEGER NOT NULL, `bandId` INTEGER NOT NULL, `title` TEXT NOT NULL, `artist` TEXT NOT NULL, `artId` INTEGER NOT NULL, `trackId` INTEGER NOT NULL, `reason` TEXT NOT NULL, `isNew` INTEGER NOT NULL, PRIMARY KEY(`rank`))",
        "CREATE TABLE `negative` (`kind` TEXT NOT NULL, `id` TEXT NOT NULL, `mine` INTEGER NOT NULL, `seen` INTEGER NOT NULL, PRIMARY KEY(`kind`, `id`))",
        "CREATE TABLE `action_queue` (`key` TEXT NOT NULL, `kind` TEXT NOT NULL, `at` INTEGER NOT NULL, PRIMARY KEY(`key`, `kind`, `at`))",
        "CREATE TABLE `like_link` (`id` TEXT NOT NULL, `seeds` TEXT NOT NULL, `kind` TEXT NOT NULL, `bandId` INTEGER NOT NULL, `title` TEXT NOT NULL, `artist` TEXT NOT NULL, `at` INTEGER NOT NULL, PRIMARY KEY(`id`))",
        "CREATE TABLE `scene_play` (`sceneId` INTEGER NOT NULL, `plays` INTEGER NOT NULL, `lastAt` INTEGER NOT NULL, PRIMARY KEY(`sceneId`))",
        "CREATE TABLE `misfit_queue` (`scene` INTEGER NOT NULL, `name` TEXT NOT NULL, `key` TEXT NOT NULL, `track` INTEGER NOT NULL, `at` INTEGER NOT NULL, `reason` TEXT, PRIMARY KEY(`scene`, `key`, `track`, `at`))",
    ], [
        // Android's 14 to 15 (spec 036): how a played track was chosen; null for every play before.
        "ALTER TABLE `listen` ADD COLUMN `how` TEXT",
    ]]
}
