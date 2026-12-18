namespace Lingua.Api.Common;

public static class PhoneHelper
{
    /// <summary>
    /// Normalizes a Turkish mobile phone number to 905XXXXXXXXX (12 digits).
    /// Accepts 5XXXXXXXXX, 05XXXXXXXXX, 905XXXXXXXXX with any mask/punctuation.
    /// </summary>
    public static string? NormalizeTr(string? raw, bool required = false)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            if (required) throw AppException.BadRequest("Telefon numarası zorunludur.");
            return null;
        }
        var digits = new string(raw.Where(char.IsDigit).ToArray());
        if (digits.Length == 10 && digits.StartsWith('5')) return "90" + digits;
        if (digits.Length == 11 && digits.StartsWith("05")) return "90" + digits[1..];
        if (digits.Length == 12 && digits.StartsWith("905")) return digits;

        throw AppException.BadRequest("Geçersiz telefon numarası. Türkiye cep telefonu formatında girin (örn. 0 (5XX) XXX XX XX).");
    }

    public static string StripTurkish(string input)
    {
        if (string.IsNullOrEmpty(input)) return input;
        return input
            .Replace('ç', 'c').Replace('Ç', 'C')
            .Replace('ğ', 'g').Replace('Ğ', 'G')
            .Replace('ı', 'i').Replace('İ', 'I')
            .Replace('ö', 'o').Replace('Ö', 'O')
            .Replace('ş', 's').Replace('Ş', 'S')
            .Replace('ü', 'u').Replace('Ü', 'U');
    }
}
