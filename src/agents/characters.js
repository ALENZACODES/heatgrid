// The cast. Every agent is a character with a look, a voice and a job.
export const CAST = {
  JUNO: { name: "JUNO", role: "Your fixer", side: "crew", color: "#29e7ff", accent: "#ff2e88", skin: "#c98b6b", hair: "bob", visor: false, blurb: "Plans every job on the fly and keeps the night interesting." },
  MAVEN: { name: "MAVEN", role: "Dispatch brain", side: "law", color: "#ff3b3b", accent: "#ffd23b", skin: "#8d5a3c", hair: "headset", visor: false, blurb: "Reads your route, predicts where you are going, and sends the squad there first." },
  HOUND: { name: "HOUND", role: "Pursuit", side: "law", color: "#ff7a2e", accent: "#ffffff", skin: "#e0b08a", hair: "cap", visor: false, blurb: "Never stops chasing. Rams first, asks later." },
  VIPER: { name: "VIPER", role: "Interceptor", side: "law", color: "#b98cff", accent: "#29e7ff", skin: "#f1c7a5", hair: "helmet", visor: true, blurb: "Takes the shortcut and waits where your path is going to be." },
  BRICK: { name: "BRICK", role: "Barricades", side: "law", color: "#ffd23b", accent: "#ff3b3b", skin: "#6e4630", hair: "buzz", visor: false, blurb: "Drops steel barriers on the corners you need." },
  OWL: { name: "OWL", role: "Sky eye drone", side: "law", color: "#7dff6a", accent: "#29e7ff", skin: "#bfc7d5", hair: "drone", visor: true, blurb: "Sees over rooftops and calls your position to everyone." },
};

// Hand-written line bank. tools/forge-lines.mjs can add more lines to src/data/lines.json.
export const BASE_LINES = {
  JUNO: {
    brief_drop: ["Package at {pickup}. Get it to {drop} before the clock dies.", "Easy one. Pick up in {pickupDistrict}, drop in {dropDistrict}. Keep it clean."],
    brief_hot: ["This cargo is hot. The second you touch it, MAVEN knows. Drop it at {drop}.", "Hot pickup in {pickupDistrict}. Expect company all the way to {drop}."],
    brief_run: ["Three checkpoints, in order. I drew the route through the best corners in town.", "Checkpoint run. Hit all three before the timer, style counts."],
    brief_shake: ["You are lit up. Break their sight for {need} seconds and the job pays.", "Lose them. Alleys, parks, the beach, anything that breaks line of sight."],
    success: ["Paid. Nice driving.", "Clean. Money is in your account.", "That is why I call you first."],
    fail: ["Too slow. That is a strike.", "Client walked. Strike on your record.", "Missed it. Do not make me look bad twice."],
    calm: ["Breathe. I am lining up something quiet.", "Heat is off. Take a lap, then we work."],
  },
  MAVEN: {
    spotted: ["All units, target spotted at {street}.", "Got eyes on the runner in {district}. Closing the net."],
    lost: ["Lost visual. Fan out from {street}.", "Target dark. Search the last known in {district}."],
    predict: ["Runner is heading for {district}. Get ahead of it.", "Route predicted. Everyone off the tail, play the corners."],
    doctrine_PRESSURE: ["Doctrine: pressure. Everyone on the bumper.", "Stay on it. Make them crash."],
    doctrine_NET: ["Doctrine: net. Vipers cut, Hound pushes.", "Spread out. Cover the exits."],
    doctrine_AMBUSH: ["Doctrine: ambush. I know where they are going.", "Let them come to us. Hold the drop point."],
    recall: ["Heat dropping. Units return to patrol.", "Stand down, we lost them."],
  },
  HOUND: {
    chase: ["On the bumper!", "I see you. Pull over!", "Right behind you, runner."],
    hit: ["Contact! Contact!", "Ha, felt that one?"],
  },
  VIPER: {
    intercept: ["Cutting through {street}. I will be waiting.", "Shortcut taken. ETA {eta} seconds ahead of the runner.", "Setting the trap at {street}."],
    ambush: ["Holding the drop point in {district}.", "Parked and ready at {street}."],
  },
  BRICK: {
    block: ["Barrier going up on {street}.", "Steel down at {street}. Good luck with that."],
  },
  OWL: {
    eyes: ["Sky eye on target. Painting position.", "Over {district}. I have them."],
    search: ["Sweeping {district}. Spiral search.", "Nothing yet. Widening the circle."],
  },
};

export function fill(t, ctx) { return t.replace(/\{(\w+)\}/g, (_, k) => (ctx[k] !== undefined ? String(ctx[k]) : k)); }
