// Who gets past the door of the admin pages, for any number of people, sessions and requests, and
// for any path, method, site and account. `src/domain/gate.ts` is turned into the functions that
// are used here. The rest is what the door relies on: how Better Auth keeps its sessions.
include "../../src/domain/gate.dfy"

/// What a browser or an attacker sends as a cookie. Only this site can sign one.
datatype Cookie = NoCookie | Cookie(token: int, isSigned: bool)

datatype Session = Session(user: int, expiresAt: int)

/// One request that was answered, and whether the session of its cookie was over at that moment.
datatype Entry = Entry(path: string, cookie: Cookie, knock: Knock, answer: Answer, wasOver: bool)

datatype World = World(
  isSetUp: bool,
  now: int,
  // GitHub's numbers for each user, and the sessions, as they are in the database.
  users: map<int, seq<string>>,
  sessions: map<int, Session>,
  // Whose each passkey is, and those that were taken away.
  keys: map<int, int>,
  gone: set<int>,
  // Every token that was ever given out, and those that were signed out or ran out of time.
  given: set<int>,
  over: set<int>,
  // Users who did not come through GitHub's sign-in, but through some other hole.
  slipped: set<int>,
  log: seq<Entry>
)

ghost predicate Init(w: World) {
  w.users == map[] && w.sessions == map[] && w.keys == map[] && w.gone == {} && w.given == {} && w.over == {} && w.slipped == {} && w.log == []
}

/// The secrets come and go.
ghost predicate Configure(w: World, v: World) {
  v == w.(isSetUp := true) || v == w.(isSetUp := false)
}

/// Better Auth's own rule: the signature is right, the row is there, and its time has not passed.
ghost predicate IsLive(w: World, cookie: Cookie) {
  cookie.Cookie? && cookie.isSigned && cookie.token in w.sessions && w.now < w.sessions[cookie.token].expiresAt
}

/// What the server tells the door is true. It may not have told everything yet, and the account can
/// be known even when the session is no good, which is worse than what really happens.
ghost predicate IsTrueOf(w: World, path: string, cookie: Cookie, knock: Knock) {
  && knock.isSetUp == w.isSetUp
  && knock.place == placeOf(path)
  && (knock.who.Some? ==>
        && knock.who.value.hasSession == IsLive(w, cookie)
        && (IsLive(w, cookie) && w.sessions[cookie.token].user in w.users ==>
              knock.who.value.accounts == w.users[w.sessions[cookie.token].user]))
}

/// Anybody asks for anything, from anywhere, with any cookie. A signature cannot be made up.
ghost predicate Ask(w: World, v: World, path: string, cookie: Cookie, knock: Knock) {
  && (cookie.Cookie? && cookie.isSigned ==> cookie.token in w.given)
  && IsTrueOf(w, path, cookie, knock)
  && v == w.(log := w.log + [Entry(path, cookie, knock, answerTo(knock), cookie.Cookie? && cookie.token in w.over)])
}

/// GitHub sends somebody back and says who it is. `mapProfileToUser` asks `isOwner` before anything
/// is stored.
ghost predicate SignIn(w: World, v: World, knock: Knock, github: string, user: int, token: int, expiresAt: int) {
  && knock.isSetUp == w.isSetUp && knock.place.callback? && answerTo(knock).handOver?
  && isOwner(github)
  && token !in w.given && w.now < expiresAt
  && (user in w.users ==> github in w.users[user])
  && v == w.(users := if user in w.users then w.users else w.users[user := [github]],
             sessions := w.sessions[token := Session(user, expiresAt)],
             given := w.given + {token})
}

/// The owner's own request about passkeys, which the door hands over.
ghost predicate Keep(w: World, path: string, cookie: Cookie, knock: Knock) {
  && (cookie.Cookie? && cookie.isSigned ==> cookie.token in w.given)
  && IsTrueOf(w, path, cookie, knock)
  && knock.place.keep? && answerTo(knock).handOver?
  && IsLive(w, cookie)
}

/// Better Auth adds the passkey to the user of the session.
ghost predicate AddKey(w: World, v: World, path: string, cookie: Cookie, knock: Knock, key: int) {
  && Keep(w, path, cookie, knock)
  && key !in w.keys && key !in w.gone
  && v == w.(keys := w.keys[key := w.sessions[cookie.token].user])
}

/// One passkey is taken away, and every other session of its user ends.
ghost predicate DropKey(w: World, v: World, path: string, cookie: Cookie, knock: Knock, key: int) {
  && Keep(w, path, cookie, knock)
  && key in w.keys && w.keys[key] == w.sessions[cookie.token].user
  && var others := set t | t in w.sessions && w.sessions[t].user == w.keys[key] && t != cookie.token;
     v == w.(keys := w.keys - {key}, gone := w.gone + {key},
             sessions := w.sessions - others, over := w.over + others)
}

/// Somebody has a passkey that is in the database, and a face or a finger that unlocks it.
ghost predicate Unlock(w: World, v: World, knock: Knock, key: int, token: int, expiresAt: int) {
  && knock.isSetUp == w.isSetUp && knock.place.proof? && answerTo(knock).handOver?
  && key in w.keys && token !in w.given && w.now < expiresAt
  && v == w.(sessions := w.sessions[token := Session(w.keys[key], expiresAt)], given := w.given + {token})
}

/// A hole somewhere else makes a stranger a user with a session. The door has to hold on its own.
ghost predicate SlipIn(w: World, v: World, accounts: seq<string>, user: int, token: int, expiresAt: int) {
  && OWNER !in accounts && user !in w.users && token !in w.given
  && v == w.(users := w.users[user := accounts],
             sessions := w.sessions[token := Session(user, expiresAt)],
             given := w.given + {token},
             slipped := w.slipped + {user})
}

/// The row is gone, because somebody signed out or because it was swept up.
ghost predicate End(w: World, v: World, token: int) {
  token in w.sessions && v == w.(sessions := w.sessions - {token}, over := w.over + {token})
}

/// Time passes, and what has run out stays in the database until somebody sweeps it up.
ghost predicate Tick(w: World, v: World, later: int) {
  && w.now < later
  && v == w.(now := later, over := w.over + set t | t in w.sessions && w.sessions[t].expiresAt <= later)
}

/// A session may get more time while it lasts. Today none does, but the door must not depend on it.
ghost predicate Extend(w: World, v: World, token: int, until: int) {
  && token in w.sessions && w.now < w.sessions[token].expiresAt <= until
  && v == w.(sessions := w.sessions[token := w.sessions[token].(expiresAt := until)])
}

datatype Step =
  | Configured
  | Asked(path: string, cookie: Cookie, knock: Knock)
  | SignedIn(door: Knock, github: string, user: int, token: int, expiresAt: int)
  | AddedKey(path: string, cookie: Cookie, knock: Knock, key: int)
  | DroppedKey(path: string, cookie: Cookie, knock: Knock, key: int)
  | Unlocked(door: Knock, key: int, token: int, expiresAt: int)
  | SlippedIn(accounts: seq<string>, user: int, token: int, expiresAt: int)
  | Ended(token: int)
  | Ticked(later: int)
  | Extended(token: int, until: int)

ghost predicate Is(w: World, v: World, step: Step) {
  match step
  case Configured => Configure(w, v)
  case Asked(path, cookie, knock) => Ask(w, v, path, cookie, knock)
  case SignedIn(door, github, user, token, expiresAt) => SignIn(w, v, door, github, user, token, expiresAt)
  case AddedKey(path, cookie, knock, key) => AddKey(w, v, path, cookie, knock, key)
  case DroppedKey(path, cookie, knock, key) => DropKey(w, v, path, cookie, knock, key)
  case Unlocked(door, key, token, expiresAt) => Unlock(w, v, door, key, token, expiresAt)
  case SlippedIn(accounts, user, token, expiresAt) => SlipIn(w, v, accounts, user, token, expiresAt)
  case Ended(token) => End(w, v, token)
  case Ticked(later) => Tick(w, v, later)
  case Extended(token, until) => Extend(w, v, token, until)
}

ghost predicate Next(w: World, v: World) {
  exists step :: Is(w, v, step)
}

/// ADMIN-40, ADMIN-41: whatever was served went to a live session of the owner, and never to an old
/// cookie. All of it is shut while a secret is missing, and under any other name of the server.
ghost predicate OnlyTheOwner(entry: Entry) {
  entry.answer.read? ==>
    && entry.knock.isHome && entry.knock.isSetUp
    && entry.cookie.Cookie? && entry.cookie.isSigned && !entry.wasOver
    && entry.knock.who.Some? && entry.knock.who.value.hasSession && OWNER in entry.knock.who.value.accounts
}

/// ADMIN-43: whoever is let in comes from this site, and only reads.
ghost predicate OnlyFromHere(knock: Knock, answer: Answer) {
  answer.read? ==>
    knock.fetchSite in {None, Some("same-origin")} && knock.method_ == "GET" && knock.place.figures?
}

/// What anybody may ask of Better Auth, to sign in and out.
ghost const FOR_ANYBODY: set<(string, string)> := {
  ("/api/auth/sign-in/social", "POST"),
  ("/api/auth/callback/github", "GET"),
  ("/api/auth/sign-out", "POST"),
  ("/api/auth/passkey/generate-authenticate-options", "GET"),
  ("/api/auth/passkey/verify-authentication", "POST")
}

/// What only the owner may ask of it.
ghost const FOR_OWNER: set<(string, string)> := {
  ("/api/auth/passkey/list-user-passkeys", "GET"),
  ("/api/auth/passkey/generate-register-options", "GET"),
  ("/api/auth/passkey/verify-registration", "POST"),
  ("/api/auth/passkey/delete-passkey", "POST")
}

/// ADMIN-45, ADMIN-46: Better Auth sees nine kinds of request, few at a time, and small ones.
ghost predicate OnlyKnownWays(path: string, knock: Knock, answer: Answer) {
  answer.handOver? ==>
    && knock.isHome && knock.isSetUp
    && knock.isWithinLimit == Some(true) && knock.isSmall == Some(true)
    && (path, knock.method_) in FOR_ANYBODY + FOR_OWNER
}

/// ADMIN-47: the owner's four come from this site, with a live session of the owner.
ghost predicate OnlyOwnersKeys(entry: Entry) {
  entry.answer.handOver? && (entry.path, entry.knock.method_) in FOR_OWNER ==>
    && entry.knock.fetchSite in {None, Some("same-origin")}
    && entry.cookie.Cookie? && entry.cookie.isSigned && !entry.wasOver
    && entry.knock.who.Some? && entry.knock.who.value.hasSession && OWNER in entry.knock.who.value.accounts
}

/// ADMIN-42: whoever is in the database is the owner, unless there is another hole.
ghost predicate NoTrace(w: World) {
  && w.slipped <= w.users.Keys
  && (forall user :: user in w.users && user !in w.slipped ==> w.users[user] == [OWNER])
  && (forall user :: user in w.slipped ==> OWNER !in w.users[user])
  && (forall token :: token in w.sessions ==> w.sessions[token].user in w.users)
}

/// ADMIN-47, ADMIN-48: every passkey is the owner's, and none comes back after it was taken away.
ghost predicate KeysAreOwners(w: World) {
  && (forall key :: key in w.keys ==>
        w.keys[key] in w.users && w.keys[key] !in w.slipped && w.users[w.keys[key]] == [OWNER])
  && w.gone !! w.keys.Keys
}

/// A token that is over has no session any more, or one whose time has passed.
ghost predicate OverIsOver(w: World) {
  && w.over <= w.given && w.sessions.Keys <= w.given
  && (forall token :: token in w.over && token in w.sessions ==> w.sessions[token].expiresAt <= w.now)
}

ghost predicate Inv(w: World) {
  && NoTrace(w) && KeysAreOwners(w) && OverIsOver(w)
  && (forall entry :: entry in w.log ==>
        && OnlyTheOwner(entry)
        && OnlyFromHere(entry.knock, entry.answer)
        && OnlyKnownWays(entry.path, entry.knock, entry.answer)
        && OnlyOwnersKeys(entry))
}

/// ADMIN-40: only a live session with the owner's account opens the door.
lemma OnlyTheOwnerOpens(knock: Knock)
  ensures answerTo(knock).read? ==>
            && knock.isHome && knock.isSetUp
            && knock.who.Some? && knock.who.value.hasSession && OWNER in knock.who.value.accounts
{
}

/// ADMIN-43
lemma NobodyReadsFromAfar(knock: Knock)
  ensures OnlyFromHere(knock, answerTo(knock))
{
}

/// ADMIN-45, ADMIN-46
lemma FewReachBetterAuth(path: string, knock: Knock)
  requires knock.place == placeOf(path)
  ensures OnlyKnownWays(path, knock, answerTo(knock))
{
}

/// ADMIN-47: what is about passkeys is handed over only for the owner, and from this site.
lemma OnlyTheOwnerKeeps(path: string, knock: Knock)
  requires knock.place == placeOf(path) && answerTo(knock).handOver?
  requires (path, knock.method_) in FOR_OWNER
  ensures knock.fetchSite in {None, Some("same-origin")}
  ensures knock.who.Some? && knock.who.value.hasSession && OWNER in knock.who.value.accounts
{
}

/// Every question is about something that is not known yet, and is asked only when all that comes
/// before it is in order. So there are never more than three of them, and then the door decides.
lemma NothingIsAskedInVain(knock: Knock)
  ensures answerTo(knock).count? ==>
            && knock.isHome && knock.isSetUp && knock.isWithinLimit.None?
            && (isSigning(knock.place, knock.method_) || isKeeping(knock.place, knock.method_))
  ensures answerTo(knock).measure? ==> knock.isWithinLimit == Some(true) && knock.isSmall.None?
  ensures answerTo(knock).identify? ==>
            && knock.isHome && knock.isSetUp && knock.who.None?
            && (knock.place.figures? || isKeeping(knock.place, knock.method_))
{
}

/// ADMIN-42
lemma SignInLeavesNoTrace(w: World, v: World, door: Knock, github: string, user: int, token: int, expiresAt: int)
  requires Inv(w) && SignIn(w, v, door, github, user, token, expiresAt)
  ensures Inv(v)
  ensures w.isSetUp && door.isHome
{
}

/// ADMIN-47: so a passkey can only be added to the owner, even when a stranger has a session.
lemma KeepIsForOwner(w: World, path: string, cookie: Cookie, knock: Knock)
  requires Inv(w) && Keep(w, path, cookie, knock)
  ensures w.sessions[cookie.token].user !in w.slipped
  ensures w.users[w.sessions[cookie.token].user] == [OWNER]
{
  FewReachBetterAuth(path, knock);
  OnlyTheOwnerKeeps(path, knock);
  assert knock.who.value.accounts == w.users[w.sessions[cookie.token].user];
}

lemma StepKeepsInv(w: World, v: World)
  requires Inv(w) && Next(w, v)
  ensures Inv(v)
  ensures w.over <= v.over && w.gone <= v.gone
{
  var step :| Is(w, v, step);
  match step
  case Asked(path, cookie, knock) =>
    OnlyTheOwnerOpens(knock);
    NobodyReadsFromAfar(knock);
    FewReachBetterAuth(path, knock);
    if answerTo(knock).handOver? && (path, knock.method_) in FOR_OWNER {
      OnlyTheOwnerKeeps(path, knock);
    }
  case AddedKey(path, cookie, knock, key) =>
    KeepIsForOwner(w, path, cookie, knock);
  case DroppedKey(path, cookie, knock, key) =>
    KeepIsForOwner(w, path, cookie, knock);
  case SignedIn(door, github, user, token, expiresAt) =>
    SignInLeavesNoTrace(w, v, door, github, user, token, expiresAt);
  case _ =>
}

ghost predicate IsHistory(worlds: seq<World>) {
  |worlds| > 0 && Init(worlds[0]) && forall i :: 0 <= i < |worlds| - 1 ==> Next(worlds[i], worlds[i + 1])
}

/// Whatever happens, and for however long.
lemma EveryHistoryHolds(worlds: seq<World>)
  requires IsHistory(worlds)
  ensures forall i :: 0 <= i < |worlds| ==> Inv(worlds[i])
{
  if |worlds| > 1 {
    var before := worlds[..|worlds| - 1];
    assert IsHistory(before);
    EveryHistoryHolds(before);
    assert Inv(before[|before| - 1]);
    StepKeepsInv(worlds[|worlds| - 2], worlds[|worlds| - 1]);
  }
}

/// ADMIN-41: from the moment a session is over, its cookie opens nothing, however much later.
lemma OldCookiesStayDead(worlds: seq<World>, i: nat, j: nat, path: string, cookie: Cookie, knock: Knock)
  requires IsHistory(worlds) && i <= j < |worlds|
  requires cookie.Cookie? && cookie.token in worlds[i].over
  requires IsTrueOf(worlds[j], path, cookie, knock)
  ensures cookie.token in worlds[j].over
  ensures !answerTo(knock).read?
  decreases j - i
{
  EveryHistoryHolds(worlds);
  if i < j {
    StepKeepsInv(worlds[i], worlds[i + 1]);
    OldCookiesStayDead(worlds, i + 1, j, path, cookie, knock);
  }
}

/// ADMIN-44: whatever happened before, the owner signs in, and is inside.
lemma OwnerGetsIn(w: World, v: World, door: Knock, user: int, token: int, expiresAt: int, look: Knock)
  requires Inv(w) && SignIn(w, v, door, OWNER, user, token, expiresAt)
  requires IsTrueOf(v, "/api/admin/traffic", Cookie(token, true), look)
  requires look.isHome && look.who.Some? && look.fetchSite in {None, Some("same-origin")}
  requires look.method_ == "GET"
  ensures answerTo(look).read?
{
  assert OWNER in v.users[user];
  assert isOwner(OWNER);
}

/// ADMIN-48: from the moment a passkey is taken away, nobody signs in with it, however much later.
lemma LostKeysStayDead(worlds: seq<World>, i: nat, j: nat, key: int)
  requires IsHistory(worlds) && i <= j < |worlds| && key in worlds[i].gone
  ensures key in worlds[j].gone && key !in worlds[j].keys
  ensures forall v, knock, token, expiresAt :: !Unlock(worlds[j], v, knock, key, token, expiresAt)
  decreases j - i
{
  EveryHistoryHolds(worlds);
  if i < j {
    StepKeepsInv(worlds[i], worlds[i + 1]);
    LostKeysStayDead(worlds, i + 1, j, key);
  }
}

/// ADMIN-44: with a passkey the owner is inside as well, and GitHub is not needed for it.
lemma OwnerUnlocks(w: World, v: World, door: Knock, key: int, token: int, expiresAt: int, look: Knock)
  requires Inv(w) && Unlock(w, v, door, key, token, expiresAt)
  requires IsTrueOf(v, "/api/admin/traffic", Cookie(token, true), look)
  requires look.isHome && look.who.Some? && look.fetchSite in {None, Some("same-origin")}
  requires look.method_ == "GET"
  ensures answerTo(look).read?
{
  assert OWNER in v.users[w.keys[key]];
  assert isOwner(OWNER);
}

/// ADMIN-44: the way to the sign-in is open for everybody who behaves, so the owner can use it.
lemma SignInIsOpen(knock: Knock)
  requires knock.isHome && knock.isSetUp && knock.isWithinLimit == Some(true) && knock.isSmall == Some(true)
  requires isSigning(knock.place, knock.method_)
  ensures answerTo(knock).handOver?
{
}
