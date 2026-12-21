# Fortnite compatibility

## Test servers

Fortcy uses [Epic’s documented latency hosts](https://www.epicgames.com/help/c-34254770/c-38015632/a22355516?lang=en-US). Each test takes up to three ICMP readings per host. A region shows the lowest responding location. Missing replies can mean that the network blocks ICMP.

| Region | Test locations |
| --- | --- |
| North America | Virginia, Ohio, Iowa, Texas, Mexico, Northern California, Oregon |
| Europe | United Kingdom, France, Germany |
| Oceania | Sydney |
| Brazil | São Paulo |
| Asia | Tokyo |
| Middle East | Bahrain, Mumbai, Israel |

## Match history

Benchmark looks for match start and end markers in the Fortnite log and tests the detected game server separately from the region. When possible, Fortcy estimates its location from the [published AWS IP ranges](https://ip-ranges.amazonaws.com/ip-ranges.json). The estimate cannot identify a physical building. Test endpoints and match servers can give different results.

The match comparison groups completed games from the last 30 days by estimated location. Each location needs at least two matches with valid server ping. With only one qualifying location, the panel shows that location’s average until another qualifies.

## Set as default

Fortcy changes only the selected region and subregion in the supported local profile. It checks the profile structure and Fortnite process state first. The 42.30 tagged profile is the only verified format. An unfamiliar profile is left unchanged. Use Fortnite’s own Subregion Preference control if the profile is unsupported.

Fortcy leaves competitive region settings and the cloud cache alone. The game can replace a local preference during sync. Matchmaking, game mode and tournament policies may affect which server you receive.
