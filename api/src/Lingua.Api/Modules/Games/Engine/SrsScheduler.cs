namespace Lingua.Api.Modules.Games;

/// <summary>SM-2 variant. Wrong answers reset the card and bring it back within minutes, so it returns earlier than known cards.</summary>
public static class SrsScheduler
{
    public const double MinEase = 1.3;

    /// <param name="quality">0..5 (3+ = remembered).</param>
    public static void Apply(SrsState s, int quality, DateTime nowUtc)
    {
        quality = Math.Clamp(quality, 0, 5);
        s.ReviewCount++;
        s.LastReviewedAtUtc = nowUtc;

        if (quality >= 3)
        {
            s.IntervalDays = s.Repetitions switch
            {
                0 => 1,
                1 => 3,
                _ => (int)Math.Round(Math.Max(1, s.IntervalDays) * s.EaseFactor)
            };
            s.Repetitions++;
            s.EaseFactor = Math.Max(MinEase, s.EaseFactor + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
            s.DueAtUtc = nowUtc.AddDays(s.IntervalDays);
        }
        else
        {
            s.Repetitions = 0;
            s.IntervalDays = 0;
            s.LapseCount++;
            s.EaseFactor = Math.Max(MinEase, s.EaseFactor - 0.2);
            s.DueAtUtc = nowUtc.AddMinutes(10);
        }
    }
}
