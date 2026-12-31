"""Constants for Talk It Done."""

from homeassistant.const import Platform

DOMAIN = "talk_it_done"
CONF_SECRET = "secret"
PLATFORMS = [
    Platform.BUTTON,
    Platform.CONVERSATION,
    Platform.NUMBER,
    Platform.SELECT,
    Platform.SENSOR,
    Platform.STT,
    Platform.SWITCH,
    Platform.TIME,
]

TOPIC = "talkitdone/{}"
HEARTBEAT_S = 20  # the PC counts 70 s of silence as "off"
OFFLINE_S = 90  # the PC repeats its state every 30 s
REPLY_S = 9  # the PC acknowledges within 7 s
ANSWER_S = 50  # how long a phone or browser waits for the answer itself
BEGIN_S = 30  # how long the voice may take to begin
HEADER = 1000  # bytes: more than what a sound file begins with, so there are words in it
SPEAK_S = 60  # longer than any piece of an announcement; Home Assistant itself would wait 5 minutes
QUIET_S = 120  # how long an announcement waits for somebody who is talking to the satellite: 45 s of words, and the time to write them down
READ_S = 900  # longer than any answer spoken in one go
CUT_S = 0.5  # a piece that ends this much too soon was cut off: by the wake word, or at the Echo
TURN_S = 8  # how soon a satellite whose Wake button was pressed starts a request
WAITS_S = 1800  # how long an answer waits for the headset
BACK_S = 5  # how often it looks whether the headset is back
SPOKEN_S = 0.8  # no sentence is shorter than this
