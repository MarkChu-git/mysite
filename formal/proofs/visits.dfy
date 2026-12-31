// The protocol of `src/server/spectrum-store.ts` for any number of visitors, wavelengths, requests
// and days. `formal/Visits.tla` walks every state of a small world and also checks what has to
// happen in the end; this proves what is true at every moment in a world of any size.
//
// The actions have the same names in both. D1 runs a batch as one transaction, so each batch is one
// action, and everything else can happen between two batches.

type Visitor(==)
type Day = int
type Salt = nat

/// A name is made from a visitor and the secret of a day. SHA-256 is taken to give no name twice.
datatype Name = Name(visitor: Visitor, salt: Salt)
datatype Visit = Visit(day: Day, nm: int)
datatype Request = Request(visitor: Visitor, day: Day, nm: int, salt: Option<Salt>)
datatype Option<T> = None | Some(value: T)

datatype World = World(
  today: Day,
  // How often each wavelength was left, for good.
  counts: map<int, int>,
  visits: map<Name, Visit>,
  salts: map<Day, Salt>,
  made: Salt,
  requests: map<nat, Request>,
  // What each visitor left last on each day. The server never sees this.
  truth: map<(Visitor, Day), int>
)

function Count(w: World, nm: int): int {
  if nm in w.counts then w.counts[nm] else 0
}

ghost predicate Init(w: World) {
  w.counts == map[] && w.visits == map[] && w.salts == map[] && w.made == 0 && w.requests == map[] && w.truth == map[]
}

ghost predicate Start(w: World, v: World) {
  exists id: nat, visitor, nm :: id !in w.requests &&
    v == w.(requests := w.requests[id := Request(visitor, w.today, nm, None)])
}

ghost predicate ReadSalt(w: World, v: World) {
  exists id :: id in w.requests && w.requests[id].salt.None? &&
    var r := w.requests[id];
    if r.day in w.salts then
      v == w.(requests := w.requests[id := r.(salt := Some(w.salts[r.day]))])
    else
      v == w.(salts := w.salts[r.day := w.made], made := w.made + 1,
              requests := w.requests[id := r.(salt := Some(w.made))])
}

/// The three statements that move a visitor's light.
function Move(w: World, r: Request): World
  requires r.salt.Some?
{
  var name := Name(r.visitor, r.salt.value);
  var taken := if name in w.visits then w.counts[w.visits[name].nm := Count(w, w.visits[name].nm) - 1] else w.counts;
  var before := if r.nm in taken then taken[r.nm] else 0;
  w.(counts := taken[r.nm := before + 1],
     // The day of a visit stays, as only `nm` is written again.
     visits := w.visits[name := Visit(if name in w.visits then w.visits[name].day else r.day, r.nm)],
     truth := w.truth[(r.visitor, r.day) := r.nm])
}

ghost predicate Commit(w: World, v: World) {
  exists id :: id in w.requests && w.requests[id].salt.Some? &&
    v == Move(w, w.requests[id]).(requests := w.requests - {id})
}

ghost predicate Die(w: World, v: World) {
  exists id :: id in w.requests && v == w.(requests := w.requests - {id})
}

/// No request lives for a whole day, so it ends on the day it began or on the next.
ghost predicate Midnight(w: World, v: World) {
  (forall id :: id in w.requests ==> w.requests[id].day == w.today) && v == w.(today := w.today + 1)
}

ghost predicate Forget(w: World, v: World) {
  v == w.(visits := map name | name in w.visits && w.visits[name].day + 1 >= w.today :: w.visits[name],
          salts := map day | day in w.salts && day + 1 >= w.today :: w.salts[day])
}

ghost predicate Next(w: World, v: World) {
  Start(w, v) || ReadSalt(w, v) || Commit(w, v) || Die(w, v) || Midnight(w, v) || Forget(w, v)
}

/// Who left this wavelength, and on which day.
function Who(truth: map<(Visitor, Day), int>, nm: int): set<(Visitor, Day)> {
  set key | key in truth && truth[key] == nm
}

/// LIGHT-01, LIGHT-02, LIGHT-08, LIGHT-09: each visitor counts once a day, for what they left last.
ghost predicate CountsAreTrue(w: World) {
  forall nm :: Count(w, nm) == |Who(w.truth, nm)|
}

/// A name never means two different days.
ghost predicate NamesHoldForOneDay(w: World) {
  forall a, b :: a in w.visits && b in w.visits && a.salt == b.salt ==> w.visits[a].day == w.visits[b].day
}

ghost predicate Inv(w: World) {
  && CountsAreTrue(w)
  && NamesHoldForOneDay(w)
  // No secret is made twice.
  && (forall day :: day in w.salts ==> w.salts[day] < w.made && day <= w.today)
  && (forall a, b :: a in w.salts && b in w.salts && w.salts[a] == w.salts[b] ==> a == b)
  && (forall name :: name in w.visits ==> name.salt < w.made)
  // A secret in use is the one of its day, for as long as it can be used.
  && (forall id :: id in w.requests ==>
        var r := w.requests[id];
        w.today - 1 <= r.day <= w.today &&
        (r.salt.Some? ==> r.day in w.salts && w.salts[r.day] == r.salt.value))
  // A visit and the secret of its day are forgotten together.
  && (forall name :: name in w.visits ==>
        var day := w.visits[name].day; day in w.salts && w.salts[day] == name.salt)
  // What is remembered is true, and nobody is forgotten while they can still come back.
  && (forall name :: name in w.visits ==>
        (name.visitor, w.visits[name].day) in w.truth && w.truth[(name.visitor, w.visits[name].day)] == w.visits[name].nm)
  && (forall key :: key in w.truth && key.1 + 1 >= w.today ==>
        key.1 in w.salts && Name(key.0, w.salts[key.1]) in w.visits)
}

lemma MoveKeepsCounts(w: World, r: Request)
  requires Inv(w) && r.salt.Some?
  requires w.today - 1 <= r.day <= w.today && r.day in w.salts && w.salts[r.day] == r.salt.value
  ensures CountsAreTrue(Move(w, r))
{
  var v := Move(w, r);
  var key := (r.visitor, r.day);
  var name := Name(r.visitor, r.salt.value);
  assert name in w.visits <==> key in w.truth;
  forall nm ensures Count(v, nm) == |Who(v.truth, nm)| {
    var others := Who(w.truth, nm) - {key};
    assert Who(v.truth, nm) == if nm == r.nm then others + {key} else others;
    assert Count(w, nm) == |Who(w.truth, nm)|;
  }
}

lemma StepKeepsInv(w: World, v: World)
  requires Inv(w) && Next(w, v)
  ensures Inv(v)
{
  if Commit(w, v) {
    var id :| id in w.requests && w.requests[id].salt.Some? && v == Move(w, w.requests[id]).(requests := w.requests - {id});
    MoveKeepsCounts(w, w.requests[id]);
  }
}

ghost predicate IsHistory(worlds: seq<World>) {
  |worlds| > 0 && Init(worlds[0]) && forall i :: 0 <= i < |worlds| - 1 ==> Next(worlds[i], worlds[i + 1])
}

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
  } else {
    forall nm ensures Count(worlds[0], nm) == |Who(worlds[0].truth, nm)| {
      assert Who(worlds[0].truth, nm) == {};
    }
  }
}

/// LIGHT-06: forgetting never takes light away.
lemma ForgettingTakesNoLight(w: World, v: World)
  requires Forget(w, v)
  ensures v.counts == w.counts
{
}

/// LIGHT-06: after the clean-up, nothing is left from before yesterday.
lemma OldIsForgotten(w: World, v: World)
  requires Forget(w, v)
  ensures forall name :: name in v.visits ==> v.visits[name].day + 1 >= v.today
  ensures forall day :: day in v.salts ==> day + 1 >= v.today
{
}
