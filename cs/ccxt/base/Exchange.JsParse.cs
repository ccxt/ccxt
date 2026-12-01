namespace ccxt;

using System.Globalization;

// Typed, non-throwing twin of the TS global parseFloat(string) for operands the C# printer
// proved `string` / `string?`: ECMAScript prefix parsing (whitespace, sign, longest numeric prefix), invariant
// culture, and null (never a throw) for no numeric prefix or a null string.
public static class JsParse
{
    // ECMAScript WhiteSpace + LineTerminator
    private static bool IsJsSpace(char c) => char.IsWhiteSpace(c) || c == '\uFEFF';

    private static int SkipSpace(string s)
    {
        int i = 0;
        while (i < s.Length && IsJsSpace(s[i]))
        {
            i++;
        }
        return i;
    }

    // parseFloat(string): StrDecimalLiteral prefix (sign, Infinity, digits[.digits][e[sign]digits])
    public static double? parseFloat(string s)
    {
        if (s == null)
        {
            return null;
        }
        int i = SkipSpace(s);
        int start = i;
        if (i < s.Length && (s[i] == '+' || s[i] == '-'))
        {
            i++;
        }
        if (string.CompareOrdinal(s, i, "Infinity", 0, 8) == 0)
        {
            return s[start] == '-' ? double.NegativeInfinity : double.PositiveInfinity;
        }
        int intDigits = 0;
        while (i < s.Length && s[i] >= '0' && s[i] <= '9')
        {
            i++;
            intDigits++;
        }
        int fracDigits = 0;
        if (i < s.Length && s[i] == '.')
        {
            int j = i + 1;
            while (j < s.Length && s[j] >= '0' && s[j] <= '9')
            {
                j++;
                fracDigits++;
            }
            if (intDigits > 0 || fracDigits > 0)
            {
                i = j;
            }
        }
        if (intDigits == 0 && fracDigits == 0)
        {
            return null;
        }
        if (i < s.Length && (s[i] == 'e' || s[i] == 'E'))
        {
            int j = i + 1;
            if (j < s.Length && (s[j] == '+' || s[j] == '-'))
            {
                j++;
            }
            int expDigits = 0;
            while (j < s.Length && s[j] >= '0' && s[j] <= '9')
            {
                j++;
                expDigits++;
            }
            if (expDigits > 0)
            {
                i = j;
            }
        }
        double result;
        if (double.TryParse(s.Substring(start, i - start), NumberStyles.Float, CultureInfo.InvariantCulture, out result))
        {
            return result;
        }
        return null;
    }
}
