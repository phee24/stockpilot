import asyncio, subprocess, json, os
import edge_tts

VOICE = "en-US-AriaNeural"
OUT = "/home/hatch/workspace/base-stocks-maxxing/programmable-markets/record/audio"
os.makedirs(OUT, exist_ok=True)

SEGS = {
 "segA": "Meet StockPilot: programmable stock markets on Base Sepolia. Five tokenized stocks, priced live from CoinGecko. Tesla is at three hundred forty-six dollars fifty-nine. Nvidia is at one hundred twenty-seven dollars twelve. Apple is at three hundred forty-one dollars thirty-six. Strategy is at sixty-two dollars and five cents. And the S and P 500 is at seven hundred nine dollars forty-two.",
 "segB": "Everything runs on virtual USDC. The portfolio starts at ten thousand dollars, with no real money and no wallet needed. Rules are evaluated against those live prices every thirty seconds, or right now, on demand.",
 "segC": "First, a weekly DCA rule: buy one hundred USDC of Tesla every week. I create the rule, then press Simulate tick. The first buy executes at the live price: one hundred dollars for zero point two eight eight five two five Tesla xStock. The balance drops to nine thousand nine hundred dollars.",
 "segD": "Next, I open a Nvidia position with a one hundred dollar sim buy, then guard it with an eight percent stop-loss. The rule records the entry at one hundred twenty-seven dollars twelve, the live price.",
 "segE": "Demo trigger forces the stop-loss to execute at the current live price. It sells zero point seven eight six six five eight Nvidia xStock for one hundred dollars, and the rule is marked triggered.",
 "segF": "Every execution is recorded in the history, and the portfolio updates instantly. The weekly Tesla DCA stays active, the Nvidia position is closed, and nine thousand nine hundred dollars of virtual USDC is still ready to deploy. StockPilot: tokenized stocks, programmed.",
}

async def main():
    for name, text in SEGS.items():
        path = os.path.join(OUT, name + ".mp3")
        comm = edge_tts.Communicate(text, VOICE, rate="+0%",
                                    proxy=os.environ.get("https_proxy"))
        await comm.save(path)
        print("saved", name)

asyncio.run(main())
for name in SEGS:
    p = os.path.join(OUT, name + ".mp3")
    r = subprocess.run(["ffprobe", "-v", "quiet", "-show_entries", "format=duration",
                        "-of", "json", p], capture_output=True, text=True)
    print(name, round(float(json.loads(r.stdout)["format"]["duration"]), 2), "s")
