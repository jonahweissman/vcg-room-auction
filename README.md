# Roomwise VCG Auction

Static web app for assigning rooms with a VCG-style auction.

## Run

Open `index.html` directly in a browser, or serve the folder:

```bash
cd /Users/jonah/vcg-room-auction
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Notes

- Assumes the number of roommates equals the number of rooms.
- Finds the assignment that maximizes total reported value.
- Calculates each roommate's VCG payment as the harm imposed on others.
- Adds an equal rent-balancing adjustment so final payments sum to total rent.
