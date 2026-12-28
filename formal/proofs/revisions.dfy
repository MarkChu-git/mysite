// What is published and what visitors see, for any number of editors, saves, visitors and parts of
// the server, and for however long. `src/domain/revisions.ts` is turned into the functions that are
// used here. The actions are those of `formal/revisions.tla.ts` and `formal/published.tla.ts`.
include "../../src/domain/revisions.dfy"

/// `seen` is the revision that its owner had really seen when they wrote it.
datatype Saved = Saved(seen: int, words: int, at: int)
datatype Save = Save(from: int, seen: int, words: int)
datatype Editor = Editor(draft: Draft, seen: int, request: Option<Save>, answer: Option<int>)

/// What one part of the server shows, and what it asks the database for its visitors.
datatype Part = Part(shown: Shown, words: int)
datatype Row = Row(revision: int, words: int)
datatype Question = Question(part: nat, asked: int, found: Option<Row>)

datatype World = World(
  now: int,
  // Revision 1 is the first one here. Revision 0 is the text in the repository.
  log: seq<Saved>,
  editors: map<nat, Editor>,
  // Saves that no editor waits for any longer.
  late: multiset<Save>,
  parts: map<nat, Part>,
  questions: map<nat, Question>
)

const REPOSITORY := 0

function WordsOf(log: seq<Saved>, revision: int): int
  requires 0 <= revision <= |log|
{
  if revision == 0 then REPOSITORY else log[revision - 1].words
}

ghost predicate Init(w: World) {
  w == World(0, [], map[], multiset{}, map[], map[])
}

/// One SQL statement looks and writes.
function Take(w: World, save: Save): World {
  if mayFollow(|w.log|, save.from) then w.(log := w.log + [Saved(save.seen, save.words, w.now)]) else w
}

/// An editor is opened with the latest revision, or gets it in place of what was in it.
ghost predicate Open(w: World, v: World) {
  exists id: nat ::
    if id in w.editors then
      !w.editors[id].draft.isSending &&
      v == w.(editors := w.editors[id := w.editors[id].(
        draft := nextDraft(w.editors[id].draft, opened_(|w.log|)), seen := |w.log|)])
    else
      v == w.(editors := w.editors[id := Editor(firstDraft(|w.log|), |w.log|, None, None)])
}

/// The owner may have written anything. What they write is a restored revision, too.
ghost predicate Send(w: World, v: World) {
  exists id: nat, words: int :: id in w.editors && canSave(w.editors[id].draft) &&
    var e := w.editors[id];
    v == w.(editors := w.editors[id := e.(
      draft := nextDraft(e.draft, sent), request := Some(Save(e.draft.from, e.seen, words)))])
}

ghost predicate Arrive(w: World, v: World) {
  exists id: nat :: id in w.editors && w.editors[id].request.Some? &&
    var e := w.editors[id];
    var taken := Take(w, e.request.value);
    var answer := if |taken.log| > |w.log| then |taken.log| else 0;
    v == taken.(editors := w.editors[id := e.(request := None, answer := Some(answer))])
}

ghost predicate Answered(w: World, v: World) {
  exists id: nat, isSame: bool :: id in w.editors && w.editors[id].answer.Some? &&
    var e := w.editors[id];
    var number := e.answer.value;
    if number > 0 then
      v == w.(editors := w.editors[id := e.(draft := nextDraft(e.draft, saved(number)), answer := None, seen := number)])
    else
      v == w.(editors := w.editors[id := e.(
        draft := nextDraft(e.draft, refused(|w.log|, isSame)), answer := None, seen := if isSame then |w.log| else e.seen)])
}

ghost predicate GiveUp(w: World, v: World) {
  exists id: nat :: id in w.editors && w.editors[id].draft.isSending &&
    var e := w.editors[id];
    v == w.(
      editors := w.editors[id := e.(draft := nextDraft(e.draft, failed), request := None, answer := None)],
      late := if e.request.Some? then w.late + multiset{e.request.value} else w.late)
}

ghost predicate ArriveLate(w: World, v: World) {
  exists save :: save in w.late && v == Take(w, save).(late := w.late - multiset{save})
}

/// The owner looks at the later revision, and goes on with their own words.
ghost predicate Insist(w: World, v: World) {
  exists id: nat :: id in w.editors && w.editors[id].draft.newer.Some? &&
    var e := w.editors[id];
    v == w.(editors := w.editors[id := e.(draft := nextDraft(e.draft, insisted), seen := e.draft.newer.value)])
}

ghost predicate Wait(w: World, v: World) {
  exists later :: later >= w.now && v == w.(now := later)
}

/// A new part of the server begins with the texts of the repository.
ghost predicate StartPart(w: World, v: World) {
  exists id: nat :: id !in w.parts && v == w.(parts := w.parts[id := Part(Shown(0, 0), REPOSITORY)])
}

ghost predicate Ask(w: World, v: World) {
  exists id: nat, part: nat :: id !in w.questions && part in w.parts && !isFresh(w.parts[part].shown, w.now) &&
    v == w.(questions := w.questions[id := Question(part, w.now, None)])
}

/// The words and their number are in one row.
ghost predicate Look(w: World, v: World) {
  exists id: nat :: id in w.questions && w.questions[id].found.None? &&
    v == w.(questions := w.questions[id := w.questions[id].(found := Some(Row(|w.log|, WordsOf(w.log, |w.log|))))])
}

ghost predicate Show(w: World, v: World) {
  exists id: nat :: id in w.questions && w.questions[id].found.Some? && w.questions[id].part in w.parts &&
    var q := w.questions[id];
    var part := w.parts[q.part];
    var next := nextShown(part.shown, q.found.value.revision, q.asked);
    var words := if next.revision == q.found.value.revision then q.found.value.words else part.words;
    v == w.(parts := w.parts[q.part := Part(next, words)], questions := w.questions - {id})
}

/// The database is away or too slow. What was shown before stays.
ghost predicate Lose(w: World, v: World) {
  exists id: nat :: id in w.questions && v == w.(questions := w.questions - {id})
}

ghost predicate Next(w: World, v: World) {
  || Open(w, v) || Send(w, v) || Arrive(w, v) || Answered(w, v) || GiveUp(w, v) || ArriveLate(w, v)
  || Insist(w, v) || Wait(w, v) || StartPart(w, v) || Ask(w, v) || Look(w, v) || Show(w, v) || Lose(w, v)
}

/// ADMIN-33: whoever wrote a revision had seen the one that it covers.
ghost predicate NothingIsLost(w: World) {
  forall i :: 0 <= i < |w.log| ==> w.log[i].seen == i
}

/// ADMIN-34: visitors see one published revision, or the repository, and never a part of either.
ghost predicate ShownIsWhole(w: World) {
  forall id :: id in w.parts ==>
    var part := w.parts[id];
    0 <= part.shown.revision <= |w.log| && part.words == WordsOf(w.log, part.shown.revision)
}

/// Everything that this misses was saved after `moment`.
ghost predicate MissesOnlyLater(log: seq<Saved>, revision: int, moment: int) {
  forall i :: 0 <= revision <= i < |log| ==> log[i].at >= moment
}

/// ADMIN-34: what is shown without a look at the database is at most a minute old.
ghost predicate ShownIsRecent(w: World) {
  forall id :: id in w.parts && isFresh(w.parts[id].shown, w.now) ==>
    forall i :: w.parts[id].shown.revision <= i < |w.log| ==> i >= 0 ==> w.log[i].at > w.now - 60000
}

ghost predicate EditorHolds(w: World, e: Editor) {
  && e.draft.from == e.seen
  && (e.draft.isSending <==> e.request.Some? || e.answer.Some?)
  && (e.request.Some? ==> e.answer.None? && e.request.value.from == e.request.value.seen)
  && (e.answer.Some? ==> e.answer.value <= |w.log|)
}

ghost predicate Inv(w: World) {
  && w.now >= 0
  && NothingIsLost(w)
  && ShownIsWhole(w)
  && (forall i :: 0 <= i < |w.log| ==> 0 <= w.log[i].at <= w.now)
  && (forall id :: id in w.editors ==> EditorHolds(w, w.editors[id]))
  && (forall save :: save in w.late ==> save.from == save.seen)
  && (forall id :: id in w.parts ==>
        var asked := w.parts[id].shown.until - 60000;
        asked <= w.now && MissesOnlyLater(w.log, w.parts[id].shown.revision, asked))
  && (forall id :: id in w.questions ==>
        var q := w.questions[id];
        0 <= q.asked <= w.now &&
        (q.found.Some? ==>
          var row := q.found.value;
          0 <= row.revision <= |w.log| && row.words == WordsOf(w.log, row.revision) &&
          MissesOnlyLater(w.log, row.revision, q.asked)))
}

lemma TakeKeepsInv(w: World, save: Save)
  requires Inv(w) && save.from == save.seen
  ensures Inv(Take(w, save))
{
  var v := Take(w, save);
  forall id | id in v.editors ensures EditorHolds(v, v.editors[id]) {
    assert EditorHolds(w, w.editors[id]);
  }
  forall id | id in v.parts
    ensures MissesOnlyLater(v.log, v.parts[id].shown.revision, v.parts[id].shown.until - 60000)
  {
    assert MissesOnlyLater(w.log, w.parts[id].shown.revision, w.parts[id].shown.until - 60000);
  }
}

lemma EditorsKeepInv(w: World, v: World)
  requires Inv(w) && (Open(w, v) || Send(w, v) || Answered(w, v) || GiveUp(w, v) || Insist(w, v))
  ensures Inv(v)
{
  assert v.log == w.log && v.parts == w.parts && v.questions == w.questions && v.now == w.now;
  forall id | id in v.editors ensures EditorHolds(v, v.editors[id]) {
    if id in w.editors {
      assert EditorHolds(w, w.editors[id]);
    }
    if Answered(w, v) && v.editors[id] != w.editors[id] {
      var e := w.editors[id];
      assert e.draft.isSending && e.answer.Some?;
      if e.answer.value > 0 {
        assert nextDraft(e.draft, saved(e.answer.value)).from == e.answer.value;
      } else {
        assert nextDraft(e.draft, refused(|w.log|, true)).from == |w.log|;
        assert nextDraft(e.draft, refused(|w.log|, false)).from == e.draft.from;
      }
    }
  }
}

lemma ArrivingKeepsInv(w: World, v: World)
  requires Inv(w) && (Arrive(w, v) || ArriveLate(w, v))
  ensures Inv(v)
{
  if Arrive(w, v) {
    var id: nat :| id in w.editors && w.editors[id].request.Some? &&
      var e := w.editors[id];
      var taken := Take(w, e.request.value);
      var answer := if |taken.log| > |w.log| then |taken.log| else 0;
      v == taken.(editors := w.editors[id := e.(request := None, answer := Some(answer))]);
    assert EditorHolds(w, w.editors[id]);
    TakeKeepsInv(w, w.editors[id].request.value);
    var taken := Take(w, w.editors[id].request.value);
    forall other | other in v.editors ensures EditorHolds(v, v.editors[other]) {
      assert EditorHolds(taken, taken.editors[other]);
    }
  } else {
    var save :| save in w.late && v == Take(w, save).(late := w.late - multiset{save});
    TakeKeepsInv(w, save);
    var taken := Take(w, save);
    forall id | id in v.editors ensures EditorHolds(v, v.editors[id]) {
      assert EditorHolds(taken, taken.editors[id]);
    }
  }
}

lemma ShowingKeepsInv(w: World, v: World)
  requires Inv(w)
  requires Wait(w, v) || StartPart(w, v) || Ask(w, v) || Look(w, v) || Show(w, v) || Lose(w, v)
  ensures Inv(v)
{
  assert v.log == w.log && v.editors == w.editors && v.late == w.late;
  forall id | id in v.editors ensures EditorHolds(v, v.editors[id]) {
    assert EditorHolds(w, w.editors[id]);
  }
}

lemma StepKeepsInv(w: World, v: World)
  requires Inv(w) && Next(w, v)
  ensures Inv(v)
{
  if Open(w, v) || Send(w, v) || Answered(w, v) || GiveUp(w, v) || Insist(w, v) {
    EditorsKeepInv(w, v);
  } else if Arrive(w, v) || ArriveLate(w, v) {
    ArrivingKeepsInv(w, v);
  } else {
    ShowingKeepsInv(w, v);
  }
}

ghost predicate IsHistory(worlds: seq<World>) {
  |worlds| > 0 && Init(worlds[0]) && forall i :: 0 <= i < |worlds| - 1 ==> Next(worlds[i], worlds[i + 1])
}

/// Everything that is promised at every moment.
ghost predicate Holds(w: World) {
  NothingIsLost(w) && ShownIsWhole(w) && ShownIsRecent(w)
}

lemma InvIsEnough(w: World)
  requires Inv(w)
  ensures Holds(w)
{
}

/// The step from one moment to the next, with nothing but what is needed for it.
ghost predicate {:opaque} Goes(w: World, v: World) {
  Next(w, v)
}
ghost predicate {:opaque} Good(w: World) {
  Inv(w)
}

lemma GoodStays(w: World, v: World)
  requires Good(w) && Goes(w, v)
  ensures Good(v)
{
  reveal Good(), Goes();
  StepKeepsInv(w, v);
}

lemma EveryMomentIsGood(worlds: seq<World>)
  requires |worlds| > 0 && Good(worlds[0])
  requires forall i :: 0 <= i < |worlds| - 1 ==> Goes(worlds[i], worlds[i + 1])
  ensures forall i :: 0 <= i < |worlds| ==> Good(worlds[i])
{
  if |worlds| > 1 {
    EveryMomentIsGood(worlds[..|worlds| - 1]);
    GoodStays(worlds[|worlds| - 2], worlds[|worlds| - 1]);
  }
}

/// Whatever happens, and for however long.
lemma EveryHistoryHolds(worlds: seq<World>)
  requires IsHistory(worlds)
  ensures forall i :: 0 <= i < |worlds| ==> Holds(worlds[i])
{
  assert Good(worlds[0]) by {
    reveal Good();
  }
  forall i | 0 <= i < |worlds| - 1 ensures Goes(worlds[i], worlds[i + 1]) {
    reveal Goes();
  }
  EveryMomentIsGood(worlds);
  forall i | 0 <= i < |worlds| ensures Holds(worlds[i]) {
    reveal Good();
    InvIsEnough(worlds[i]);
  }
}

/// ADMIN-33: every revision stays as it was, so every one can come back.
lemma HistoryStays(w: World, v: World)
  requires Next(w, v)
  ensures |v.log| >= |w.log| && v.log[..|w.log|] == w.log
{
}

/// Of two saves that began from the same revision, only the first one is taken.
lemma OnlyOneIsNext(w: World, one: Save, other: Save)
  requires one.from == other.from && mayFollow(|w.log|, one.from)
  ensures |Take(w, one).log| == |w.log| + 1
  ensures Take(Take(w, one), other) == Take(w, one)
{
}

/// Nobody sees the new text and then the old one again.
lemma NobodyGoesBack(w: World, v: World, id: nat)
  requires Inv(w) && Next(w, v) && id in w.parts
  ensures id in v.parts && v.parts[id].shown.revision >= w.parts[id].shown.revision
{
}
