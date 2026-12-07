Place your custom .txt map initialization files in this folder and list their filenames inside public/maps/index.json for GitHub Pages hosting.
Each .txt file can define:
  ROOM_NAME=<Title of the room>
  GRID_COLS=<Number of columns, e.g. 30 (labeled A, B, C...)>
  GRID_ROWS=<Number of rows/lines, e.g. 30 (labeled 1, 2, 3...)>
  SQUARE_DPI=<Pixels per square / map DPI scale, e.g. 70>
  GRID_COLOR=<Hex color, e.g. #e2e8f0>
  GRID_OPACITY=<0 to 0.85, e.g. 0.28>
  BATTLEMAP_URL=<Remote https:// image URL or relative images/... asset path>
  TOKEN=<Name> | <ImageURL> | <Size 1-4> | <ChessCoord e.g. E6> | <HexColor> | <HP> | <Initiative> | <Notes>

You can also configure a board live in the DM Manager panel and click "Export .txt" to generate a file ready to drop into this folder.
