package app.forma.launcher.sources;

import java.io.IOException;
import java.time.LocalDate;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

final class CorosActivities {
    private static final int LIMIT = 200;
    private static final Pattern COUNT = Pattern.compile("\\((\\d+) records?\\)", Pattern.CASE_INSENSITIVE);
    private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    private static final Pattern DISTANCE = Pattern.compile("Distance:\\s*([\\d.,]+)\\s*(km|mi|m)\\b", Pattern.CASE_INSENSITIVE);

    static JSONArray runs(McpReader reader, String start, String end) throws Exception {
        LocalDate from = LocalDate.parse(start), to = LocalDate.parse(end);
        if (from.isAfter(to) || from.plusDays(31).isBefore(to)) throw new IOException("Invalid period");
        JSONObject args = new JSONObject().put("startDate", start.replace("-", ""))
            .put("endDate", end.replace("-", "")).put("limit", LIMIT)
            .put("sportTypeCodes", new JSONArray("[100,101,102,103]"));
        String text = reader.read("querySportRecords", args);
        if (text.startsWith("\"")) text = (String) new JSONTokener(text).nextValue();
        var count = COUNT.matcher(text);
        String[] blocks = text.split("(?m)^\\s*\\d+\\.\\s+");
        int n = blocks.length - 1;
        if (count.find() ? n != Integer.parseInt(count.group(1)) : n == 0 && !text.matches("(?is).*\\b(no (sport )?|0 )records?\\b.*"))
            throw new IOException("Incomplete activity response");
        if (n >= LIMIT) throw new IOException("Too many activities");
        JSONArray rows = new JSONArray();
        for (int i = 1; i < blocks.length; i++) {
            var date = DATE.matcher(blocks[i]);
            var distance = DISTANCE.matcher(blocks[i]);
            if (!date.find() || !distance.find()) throw new IOException("Incomplete activity");
            LocalDate day = LocalDate.parse(date.group());
            if (day.isBefore(from) || day.isAfter(to)) continue;
            double value = Double.parseDouble(distance.group(1).replace(",", ""));
            String unit = distance.group(2);
            double km = unit.equalsIgnoreCase("mi") ? value * 1.609344 : unit.equalsIgnoreCase("m") ? value / 1000 : value;
            rows.put(new JSONObject().put("date", day.toString()).put("km", km));
        }
        return rows;
    }
}
