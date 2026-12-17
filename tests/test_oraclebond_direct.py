"""Direct-mode tests for contracts/oraclebond-studionet.py.
Run: python3 tests/test_oraclebond_direct.py
"""
import importlib.util, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; ROOT = HERE.parent
sys.path.insert(0, str(HERE / "stubs"))
spec = importlib.util.spec_from_file_location("oraclebond", ROOT / "contracts" / "oraclebond-studionet.py")
ob = importlib.util.module_from_spec(spec); spec.loader.exec_module(ob)
import genlayer as gl
CREATOR = "0x98D18249C80B2b928C8961C44d315E1470acbeE1"
ALICE = "0x1111111111111111111111111111111111111111"
BOB = "0x2222222222222222222222222222222222222222"
URLS = "https://en.wikipedia.org/wiki/Hurricane_Milton"
PASSED, FAILED = [], []
FIELDS = ("mk_question","mk_criteria","mk_sources","mk_creator","mk_bond_percent","mk_status","mk_pool_yes","mk_pool_no","mk_bettors","mk_proposer","mk_proposed_outcome","mk_proposer_evidence","mk_proposer_bond","mk_challenger","mk_challenge_grounds","mk_challenger_evidence","mk_challenger_bond","mk_outcome","mk_confidence","mk_reasoning","mk_key_evidence","mk_paid_out","pos_yes","pos_no","pos_claimed","rep_markets_created","rep_bets_placed","rep_bets_won","rep_proposals_correct","rep_proposals_wrong","rep_challenges_won","rep_challenges_lost","rep_total_won")

def check(name, fn):
    try: fn()
    except Exception as e: FAILED.append(name); print(f"FAIL {name}: {e!r}")
    else: PASSED.append(name); print(f"PASS {name}")

def fresh(bond_percent=10):
    gl.nondet.web.render_result = "Hurricane Milton made landfall in Florida."
    gl.nondet.web.calls.clear(); gl.nondet.prompt_results.clear(); gl.nondet.prompt_calls.clear(); gl.transfers.clear()
    gl.message.sender_address = CREATOR; gl.message.value = 0
    c = ob.OracleBond()
    for f in FIELDS: setattr(c, f, dict())
    mid = c.create_market("Did Milton make landfall in Florida?",
                          "Yes if authoritative source confirms Florida landfall.",
                          URLS, bond_percent)
    return c, mid

def expect_raises(fn, frag=""):
    try: fn()
    except Exception as e:
        assert frag in str(e), f"{e!r} lacks {frag!r}"; return
    raise AssertionError("expected exception")

def bet(c, mid, who, side, amount):
    gl.message.sender_address = who; gl.message.value = amount
    return c.place_bet(mid, side)

def funded(bond_percent=10):
    c, mid = fresh(bond_percent)
    bet(c, mid, ALICE, "yes", 300_000)
    bet(c, mid, BOB, "no", 200_000)
    gl.message.sender_address = CREATOR; gl.message.value = 0
    c.close_betting(mid)
    return c, mid  # pool 500k, required bond 50k at 10%

def decision(d="yes", conf=95):
    return {"decision": d, "confidence": conf, "reasoning": "Confirmed.", "key_evidence": "Landfall in Florida."}

def propose(c, mid, who=ALICE, outcome="yes", bond=50_000):
    gl.message.sender_address = who; gl.message.value = bond
    return c.propose_resolution(mid, outcome, URLS)

def challenge(c, mid, who=BOB, bond=50_000):
    gl.message.sender_address = who; gl.message.value = bond
    return c.challenge_resolution(mid, "Dispute the outcome.", URLS)

def t_create_validation():
    c, mid = fresh(); m = c.get_market(mid)
    assert m["status"] == "open" and int(m["bond_percent"]) == 10
    gl.message.sender_address = CREATOR
    expect_raises(lambda: c.create_market("q", "c", URLS, 0), "1-50")
    expect_raises(lambda: c.create_market("q", "c", "ftp://bad", 10), "http")
    expect_raises(lambda: c.create_market("", "c", URLS, 10), "question")

def t_betting_pool():
    c, mid = fresh()
    bet(c, mid, ALICE, "yes", 300_000); bet(c, mid, ALICE, "yes", 100_000)
    bet(c, mid, BOB, "no", 200_000)
    m = c.get_market(mid)
    assert int(m["pool_yes_wei"]) == 400_000 and int(m["pool_no_wei"]) == 200_000
    assert int(c.get_position(mid, ALICE)["yes_stake_wei"]) == 400_000
    gl.message.sender_address = ALICE; gl.message.value = 0
    expect_raises(lambda: c.place_bet(mid, "yes"), "stake")
    gl.message.value = 1000
    expect_raises(lambda: c.place_bet(mid, "maybe"), "yes or no")

def t_roles_and_states():
    c, mid = fresh(); bet(c, mid, ALICE, "yes", 100_000)
    gl.message.sender_address = ALICE
    expect_raises(lambda: c.close_betting(mid), "only the creator")
    expect_raises(lambda: c.cancel_market(mid), "only the creator")
    gl.message.sender_address = CREATOR; c.close_betting(mid)
    gl.message.sender_address = ALICE; gl.message.value = 1000
    expect_raises(lambda: c.place_bet(mid, "yes"), "not open")

def t_bond_requirement():
    c, mid = funded()
    assert int(c.get_market(mid)["required_bond_wei"]) == 50_000
    expect_raises(lambda: propose(c, mid, bond=49_999), "below required")
    propose(c, mid)
    expect_raises(lambda: challenge(c, mid, who=ALICE), "own proposal")
    expect_raises(lambda: challenge(c, mid, bond=40_000), "match proposal bond")

def t_challenge_proposer_wins():
    c, mid = funded(); propose(c, mid); challenge(c, mid)
    gl.nondet.prompt_results = [decision("yes"), decision("yes", 90)]
    assert c.adjudicate(mid) == "yes"
    # proposer gets own 50k + challenger 50k slashed
    assert gl.transfers == [(ALICE, 100_000)], gl.transfers
    gl.message.sender_address = ALICE; gl.message.value = 0
    assert int(c.claim(mid)) == 500_000  # whole pool, sole yes bettor
    assert gl.transfers[-1] == (ALICE, 500_000)
    gl.message.sender_address = BOB
    assert int(c.claim(mid)) == 0  # losing side
    rep = c.get_reputation(ALICE)
    assert int(rep["proposals_correct"]) == 1 and int(rep["bets_won"]) == 1

def t_challenge_proposer_loses():
    c, mid = funded(); propose(c, mid, outcome="no"); challenge(c, mid)
    gl.nondet.prompt_results = [decision("yes")] * 2
    assert c.adjudicate(mid) == "yes"
    assert gl.transfers == [(BOB, 100_000)]  # challenger takes both bonds
    assert int(c.get_reputation(ALICE)["proposals_wrong"]) == 1
    assert int(c.get_reputation(BOB)["challenges_won"]) == 1

def t_unchallenged_finalize():
    c, mid = funded(); propose(c, mid)
    gl.message.sender_address = ALICE
    expect_raises(lambda: c.finalize_proposed(mid), "only the creator")
    gl.message.sender_address = CREATOR; gl.message.value = 0
    assert c.finalize_proposed(mid) == "yes"
    assert gl.transfers == [(ALICE, 50_000)]  # bond returned
    gl.message.sender_address = ALICE
    assert int(c.claim(mid)) == 500_000
    expect_raises(lambda: c.claim(mid), "already claimed")

def t_invalid_refund_and_cancel():
    c, mid = funded(); propose(c, mid, outcome="invalid"); challenge(c, mid)
    gl.nondet.prompt_results = [decision("invalid", 80)] * 2
    assert c.adjudicate(mid) == "invalid"
    gl.transfers.clear()
    gl.message.sender_address = ALICE; assert int(c.claim(mid)) == 300_000
    gl.message.sender_address = BOB; assert int(c.claim(mid)) == 200_000
    c2, mid2 = fresh(); bet(c2, mid2, ALICE, "no", 70_000)
    gl.message.sender_address = CREATOR; gl.message.value = 0; c2.cancel_market(mid2)
    gl.message.sender_address = ALICE; assert int(c2.claim(mid2)) == 70_000

def t_prorata_split():
    c, mid = fresh()
    bet(c, mid, ALICE, "yes", 100_000); bet(c, mid, BOB, "yes", 300_000)
    bet(c, mid, CREATOR, "no", 400_000)
    gl.message.sender_address = CREATOR; gl.message.value = 0; c.close_betting(mid)
    propose(c, mid, bond=80_000)
    gl.message.sender_address = CREATOR; c.finalize_proposed(mid)
    gl.message.sender_address = ALICE; assert int(c.claim(mid)) == 200_000
    gl.message.sender_address = BOB; assert int(c.claim(mid)) == 600_000

def t_consensus_and_range():
    c, mid = funded(); propose(c, mid); challenge(c, mid)
    gl.nondet.prompt_results = [decision("yes"), decision("no")]
    expect_raises(lambda: c.adjudicate(mid), "disagreed")
    assert c.get_market(mid)["status"] == "challenged"
    gl.nondet.prompt_results = [decision("yes", 150)]
    expect_raises(lambda: c.adjudicate(mid), "out of range")
    gl.nondet.prompt_results = [{"decision": "maybe", "confidence": 50}]
    expect_raises(lambda: c.adjudicate(mid), "unknown decision")


def t_mixed_case_sender_reputation_not_split():
    c, mid = fresh()
    mixed = "0xAbCdEf0123456789AbCdEf0123456789AbCdEf01"
    bet(c, mid, mixed, "yes", 100_000)
    for spelling in (mixed, mixed.lower()):
        assert int(c.get_reputation(spelling)["bets_placed"]) == 1, spelling
    assert int(c.get_reputation(CREATOR.lower())["markets_created"]) == 1
    assert int(c.get_position(mid, mixed.lower())["yes_stake_wei"]) == 100_000

def t_zero_winning_pool_refunds_every_stake():
    # Reviewer scenario: only yes stakes, resolves no. Claim must
    # refund the stake, not pay zero and lock the pool.
    c, mid = fresh()
    bet(c, mid, ALICE, "yes", 300_000); bet(c, mid, BOB, "yes", 200_000)
    gl.message.sender_address = CREATOR; gl.message.value = 0; c.close_betting(mid)
    propose(c, mid, outcome="no", bond=50_000)
    gl.message.sender_address = CREATOR; c.finalize_proposed(mid)
    gl.transfers.clear()
    gl.message.sender_address = ALICE; assert int(c.claim(mid)) == 300_000
    gl.message.sender_address = BOB; assert int(c.claim(mid)) == 200_000
    assert int(c.get_market(mid)["paid_out_wei"]) == 500_000
    expect_raises(lambda: c.claim(mid), "already claimed")
    # Mirror: only no stakes, resolves yes.
    c2, mid2 = fresh(); bet(c2, mid2, ALICE, "no", 70_000)
    gl.message.sender_address = CREATOR; gl.message.value = 0; c2.close_betting(mid2)
    propose(c2, mid2, outcome="yes", bond=7_000)
    gl.message.sender_address = CREATOR; c2.finalize_proposed(mid2)
    gl.message.sender_address = ALICE; assert int(c2.claim(mid2)) == 70_000

for name, fn in [("create_validation", t_create_validation), ("betting_pool", t_betting_pool),
                 ("roles_states", t_roles_and_states), ("bond_requirement", t_bond_requirement),
                 ("proposer_wins", t_challenge_proposer_wins), ("proposer_loses", t_challenge_proposer_loses),
                 ("unchallenged_finalize", t_unchallenged_finalize), ("invalid_cancel", t_invalid_refund_and_cancel),
                 ("prorata_split", t_prorata_split), ("consensus_range", t_consensus_and_range), ("mixed_case_sender", t_mixed_case_sender_reputation_not_split), ("zero_winning_pool_refund", t_zero_winning_pool_refunds_every_stake)]:
    check(name, fn)
print(f"\n{len(PASSED)}/12 passed")
sys.exit(1 if FAILED else 0)
