//! fmt.rs — a double as C++'s `ostream` prints it (`%g`, six significant digits), because the descriptions the
//! page shows ("~ t1: cutoff = 0.8") are held to the words the C++ diff wrote.
//! What a reader gets wrong: this is a display rule and nothing compares through it.

/// `%g` with the default precision of 6.
pub fn g6(v: f64) -> String {
    if v.is_nan() {
        return "nan".into();
    }
    if v.is_infinite() {
        return if v < 0.0 { "-inf" } else { "inf" }.into();
    }
    if v == 0.0 {
        return if v.is_sign_negative() { "-0" } else { "0" }.into();
    }
    let sci = format!("{v:.5e}");
    let (mantissa, exp) = sci.split_once('e').unwrap_or((&sci, "0"));
    let exp: i32 = exp.parse().unwrap_or(0);
    if !(-4..6).contains(&exp) {
        let sign = if exp < 0 { '-' } else { '+' };
        return format!("{}e{sign}{:02}", trim(mantissa), exp.abs());
    }
    let fixed = format!("{v:.*}", (5 - exp) as usize);
    trim(&fixed).to_owned()
}

fn trim(text: &str) -> &str {
    if text.contains('.') {
        text.trim_end_matches('0').trim_end_matches('.')
    } else {
        text
    }
}

#[cfg(test)]
mod tests {
    use super::g6;

    #[test]
    fn it_prints_as_percent_g() {
        for (v, want) in [
            (140.0, "140"),
            (0.8, "0.8"),
            (-6.0, "-6"),
            (0.0001, "0.0001"),
            (0.00001, "1e-05"),
            (123456.0, "123456"),
            (1234567.0, "1.23457e+06"),
            (0.1 + 0.2, "0.3"),
            (-12.5, "-12.5"),
            (1.0, "1"),
            (120.123456789, "120.123"),
        ] {
            assert_eq!(g6(v), want, "{v}");
        }
    }
}
